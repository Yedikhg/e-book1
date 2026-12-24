package store

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	_ "embed"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"github.com/lib/pq"
	"golang.org/x/crypto/bcrypt"
	"regexp"
	"strings"
	"time"
)

//go:embed tenant_schema.sql
var tenantDDL string
var schemaRE = regexp.MustCompile("^elevage_ws_[a-f0-9]{32}$")
var tokenRE = regexp.MustCompile("^[A-Za-z0-9_-]{43}$")
var ErrUnauthorized = errors.New("session invalide ou expirée")
var ErrForbidden = errors.New("accès non autorisé")
var ErrConflict = errors.New("opération impossible ou déjà effectuée")
var ErrInvalid = errors.New("informations invalides")

type Account struct {
	ID    int64  `json:"id"`
	Nom   string `json:"nom"`
	Email string `json:"email"`
}
type Workspace struct {
	ID             int64  `json:"id"`
	Nom            string `json:"nom"`
	Role           string `json:"role"`
	ProprietaireID int64  `json:"proprietaire_id"`
	Schema         string `json:"-"`
	Acteur         int64  `json:"-"`
}
type Auth struct {
	Token      string      `json:"token,omitempty"`
	Account    Account     `json:"account"`
	Workspace  Workspace   `json:"workspace"`
	Workspaces []Workspace `json:"workspaces"`
}
type Invitation struct {
	ID      int64     `json:"id"`
	Email   string    `json:"email"`
	Code    string    `json:"code,omitempty"`
	Expires time.Time `json:"expires_at"`
	Status  string    `json:"status,omitempty"`
}
type Member struct {
	ID    int64  `json:"id"`
	Nom   string `json:"nom"`
	Email string `json:"email"`
	Role  string `json:"role"`
}

func random(n int) ([]byte, error) { b := make([]byte, n); _, err := rand.Read(b); return b, err }
func opaque() (string, []byte, error) {
	b, err := random(32)
	if err != nil {
		return "", nil, err
	}
	s := base64.RawURLEncoding.EncodeToString(b)
	return s, hash(s), nil
}
func hash(s string) []byte { h := sha256.Sum256([]byte(s)); return h[:] }
func (d *DB) loadAuth(ctx context.Context, q queryer, token string, lock bool) (Auth, error) {
	var a Auth
	if !tokenRE.MatchString(token) {
		return a, ErrUnauthorized
	}
	query := `SELECT c.id,c.nom,c.email,e.id,e.nom,m.role,e.proprietaire_id,e.schema_name,m.acteur_id
 FROM sessions_exploitation s JOIN comptes c ON c.id=s.compte_id JOIN membres_exploitation m ON m.compte_id=s.compte_id AND m.exploitation_id=s.exploitation_id JOIN exploitations e ON e.id=m.exploitation_id
 WHERE s.token_hash=$1 AND s.expires_at>now() AND m.revoked_at IS NULL`
	if lock {
		query += " FOR SHARE OF m,s"
	}
	err := d.directory(q).QueryRowContext(ctx, query, hash(token)).Scan(&a.Account.ID, &a.Account.Nom, &a.Account.Email, &a.Workspace.ID, &a.Workspace.Nom, &a.Workspace.Role, &a.Workspace.ProprietaireID, &a.Workspace.Schema, &a.Workspace.Acteur)
	if errors.Is(err, sql.ErrNoRows) {
		return a, ErrUnauthorized
	}
	return a, err
}
func loadWorkspaces(ctx context.Context, q queryer, account int64) ([]Workspace, error) {
	rows, err := q.QueryContext(ctx, `SELECT e.id,e.nom,m.role,e.proprietaire_id FROM membres_exploitation m JOIN exploitations e ON e.id=m.exploitation_id WHERE m.compte_id=$1 AND m.revoked_at IS NULL ORDER BY (m.role='owner') DESC,e.id`, account)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []Workspace{}
	for rows.Next() {
		var w Workspace
		if err := rows.Scan(&w.ID, &w.Nom, &w.Role, &w.ProprietaireID); err != nil {
			return nil, err
		}
		result = append(result, w)
	}
	return result, rows.Err()
}
func (d *DB) issue(ctx context.Context, tx *sql.Tx, account, workspace int64) (Auth, error) {
	var a Auth
	token, h, err := opaque()
	if err != nil {
		return a, err
	}
	if _, err = d.directory(tx).ExecContext(ctx, `DELETE FROM sessions_exploitation WHERE expires_at<=now() AND compte_id=$1`, account); err != nil {
		return a, err
	}
	if _, err = d.directory(tx).ExecContext(ctx, `INSERT INTO sessions_exploitation(token_hash,compte_id,exploitation_id,expires_at) VALUES($1,$2,$3,now()+interval '24 hours')`, h, account, workspace); err != nil {
		return a, err
	}
	a, err = d.loadAuth(ctx, tx, token, false)
	if err != nil {
		return a, err
	}
	a.Token = token
	a.Workspaces, err = loadWorkspaces(ctx, d.directory(tx), account)
	return a, err
}

// All business queries run only under this transaction's schema. No public
// fallback and no client-controlled identifier. The shared directory's
// membership/session locks serialize revocation against business requests.
func (d *DB) Scope(ctx context.Context, token string, fn func(context.Context, Auth) error) error {
	return d.Tx(ctx, func(tx *sql.Tx) error {
		a, err := d.loadAuth(ctx, tx, token, true)
		if err != nil {
			return err
		}
		if !schemaRE.MatchString(a.Workspace.Schema) {
			return ErrForbidden
		}
		if _, err = d.directory(tx).ExecContext(ctx, `SELECT set_config('search_path',$1,true)`, pq.QuoteIdentifier(a.Workspace.Schema)+",pg_catalog"); err != nil {
			return err
		}
		return fn(context.WithValue(ctx, txKey{}, tx), a)
	})
}
func (d *DB) Me(ctx context.Context, token string) (Auth, error) {
	var a Auth
	err := d.Tx(ctx, func(tx *sql.Tx) error {
		var err error
		a, err = d.loadAuth(ctx, tx, token, true)
		if err != nil {
			return err
		}
		a.Workspaces, err = loadWorkspaces(ctx, d.directory(tx), a.Account.ID)
		return err
	})
	return a, err
}
func (d *DB) createWorkspace(ctx context.Context, tx *sql.Tx, account Account, nom string) (int64, error) {
	b, err := random(16)
	if err != nil {
		return 0, err
	}
	schema := "elevage_ws_" + hex.EncodeToString(b)
	var old string
	if err := d.directory(tx).QueryRowContext(ctx, "SHOW search_path").Scan(&old); err != nil {
		return 0, err
	}
	if _, err = d.directory(tx).ExecContext(ctx, "CREATE SCHEMA "+pq.QuoteIdentifier(schema)); err != nil {
		return 0, err
	}
	if _, err = d.directory(tx).ExecContext(ctx, "REVOKE ALL ON SCHEMA "+pq.QuoteIdentifier(schema)+" FROM PUBLIC"); err != nil {
		return 0, err
	}

	if _, err = d.directory(tx).ExecContext(ctx, `SELECT set_config('search_path',$1,true)`, pq.QuoteIdentifier(schema)+",pg_catalog"); err != nil {
		return 0, err
	}
	if _, err = d.directory(tx).ExecContext(ctx, tenantDDL); err != nil {
		return 0, err
	}
	if _, err = d.directory(tx).ExecContext(ctx, "REVOKE ALL ON ALL TABLES IN SCHEMA "+pq.QuoteIdentifier(schema)+" FROM PUBLIC; REVOKE ALL ON ALL SEQUENCES IN SCHEMA "+pq.QuoteIdentifier(schema)+" FROM PUBLIC"); err != nil {
		return 0, err
	}

	var actor, owner int64
	if err = d.directory(tx).QueryRowContext(ctx, `INSERT INTO utilisateurs(nom,pin_hash) VALUES($1,'disabled') RETURNING id`, account.Nom).Scan(&actor); err != nil {
		return 0, err
	}
	if err = d.directory(tx).QueryRowContext(ctx, `INSERT INTO proprietaires(nom) VALUES($1) RETURNING id`, account.Nom).Scan(&owner); err != nil {
		return 0, err
	}
	if _, err = d.directory(tx).ExecContext(ctx, `SELECT set_config('search_path',$1,true)`, old); err != nil {
		return 0, err
	}
	var id int64
	if err = d.directory(tx).QueryRowContext(ctx, `INSERT INTO exploitations(nom,schema_name,owner_id,proprietaire_id) VALUES($1,$2,$3,$4) RETURNING id`, nom, schema, account.ID, owner).Scan(&id); err != nil {
		return 0, err
	}
	_, err = d.directory(tx).ExecContext(ctx, `INSERT INTO membres_exploitation(exploitation_id,compte_id,role,acteur_id) VALUES($1,$2,'owner',$3)`, id, account.ID, actor)
	return id, err
}
func (d *DB) Register(ctx context.Context, nom, email, password, workspace, code string) (Auth, error) {
	var a Auth
	hashed, err := bcrypt.GenerateFromPassword([]byte(password), 12)
	if err != nil {
		return a, ErrInvalid
	}
	err = d.Tx(ctx, func(tx *sql.Tx) error {
		account := Account{Nom: nom, Email: email}
		if err := d.directory(tx).QueryRowContext(ctx, `INSERT INTO comptes(nom,email,password_hash) VALUES($1,$2,$3) ON CONFLICT(email) DO NOTHING RETURNING id`, nom, email, string(hashed)).Scan(&account.ID); errors.Is(err, sql.ErrNoRows) {
			// An invited former reader may join again using their existing
			// account password and the new, matching invitation. No role promotion.
			if code == "" {
				return ErrConflict
			}
			var existing string
			if err = d.directory(tx).QueryRowContext(ctx, `SELECT id,nom,password_hash FROM comptes WHERE email=$1`, email).Scan(&account.ID, &account.Nom, &existing); err != nil {
				return err
			}
			if bcrypt.CompareHashAndPassword([]byte(existing), []byte(password)) != nil {
				return ErrUnauthorized
			}
		} else if err != nil {
			return err
		}
		var ws int64
		var err error
		if code != "" {
			ws, err = d.acceptInvite(ctx, tx, account, code)
		} else {
			ws, err = d.createWorkspace(ctx, tx, account, workspace)
		}
		if err != nil {
			return err
		}
		a, err = d.issue(ctx, tx, account.ID, ws)
		return err
	})
	return a, err
}

// A fixed-cost dummy verification avoids a cheap email-existence oracle.
var dummyHash, _ = bcrypt.GenerateFromPassword([]byte("not-a-real-account-password"), 12)

func (d *DB) Login(ctx context.Context, email, password string) (Auth, error) {
	var a Auth
	var id int64
	var pwHash string
	err := d.directory(d.db).QueryRowContext(ctx, `SELECT id,password_hash FROM comptes WHERE email=$1`, email).Scan(&id, &pwHash)
	if errors.Is(err, sql.ErrNoRows) {
		_ = bcrypt.CompareHashAndPassword(dummyHash, []byte(password))
		return a, ErrUnauthorized
	}
	if err != nil {
		return a, err
	}
	if bcrypt.CompareHashAndPassword([]byte(pwHash), []byte(password)) != nil {
		return a, ErrUnauthorized
	}
	err = d.Tx(ctx, func(tx *sql.Tx) error {
		ws, err := loadWorkspaces(ctx, d.directory(tx), id)
		if err != nil {
			return err
		}
		if len(ws) == 0 {
			return ErrForbidden
		}
		a, err = d.issue(ctx, tx, id, ws[0].ID)
		return err
	})
	return a, err
}
func (d *DB) Logout(ctx context.Context, token string) error {
	if !tokenRE.MatchString(token) {
		return ErrUnauthorized
	}
	_, err := d.directory(d.db).ExecContext(ctx, `DELETE FROM sessions_exploitation WHERE token_hash=$1`, hash(token))
	return err
}
func (d *DB) Switch(ctx context.Context, token string, ws int64) (Auth, error) {
	var out Auth
	err := d.Tx(ctx, func(tx *sql.Tx) error {
		a, err := d.loadAuth(ctx, tx, token, false)
		if err != nil {
			return err
		}
		var b bool
		if err = d.directory(tx).QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM membres_exploitation WHERE compte_id=$1 AND exploitation_id=$2 AND revoked_at IS NULL)`, a.Account.ID, ws).Scan(&b); err != nil {
			return err
		}
		if !b {
			return ErrForbidden
		}
		out, err = d.issue(ctx, tx, a.Account.ID, ws)
		if err != nil {
			return err
		}
		_, err = d.directory(tx).ExecContext(ctx, `DELETE FROM sessions_exploitation WHERE token_hash=$1`, hash(token))
		return err
	})
	return out, err
}
func owner(a Auth) error {
	if a.Workspace.Role != "owner" {
		return ErrForbidden
	}
	return nil
}
func (d *DB) Invite(ctx context.Context, token, email string) (Invitation, error) {
	var inv Invitation
	err := d.Tx(ctx, func(tx *sql.Tx) error {
		a, err := d.loadAuth(ctx, tx, token, true)
		if err != nil {
			return err
		}
		if err = owner(a); err != nil {
			return err
		}
		if email == a.Account.Email {
			return ErrInvalid
		}
		code, h, err := opaque()
		if err != nil {
			return err
		}
		inv = Invitation{Email: email, Code: code, Status: "pending"}
		if _, err = d.directory(tx).ExecContext(ctx, `UPDATE invitations_exploitation SET revoked_at=now() WHERE exploitation_id=$1 AND email=$2 AND used_at IS NULL AND revoked_at IS NULL`, a.Workspace.ID, email); err != nil {
			return err
		}
		return d.directory(tx).QueryRowContext(ctx, `INSERT INTO invitations_exploitation(exploitation_id,email,code_hash,expires_at) VALUES($1,$2,$3,now()+interval '48 hours') RETURNING id,expires_at`, a.Workspace.ID, email, h).Scan(&inv.ID, &inv.Expires)
	})
	return inv, err
}
func (d *DB) acceptInvite(ctx context.Context, tx *sql.Tx, a Account, code string) (int64, error) {
	if !tokenRE.MatchString(code) {
		return 0, ErrInvalid
	}
	var ws, id int64
	var email, schema string
	err := d.directory(tx).QueryRowContext(ctx, `SELECT i.id,i.exploitation_id,i.email,e.schema_name FROM invitations_exploitation i JOIN exploitations e ON e.id=i.exploitation_id WHERE i.code_hash=$1 AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at>now() FOR UPDATE OF i`, hash(code)).Scan(&id, &ws, &email, &schema)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, ErrInvalid
	}
	if err != nil {
		return 0, err
	}
	if email != a.Email || !schemaRE.MatchString(schema) {
		return 0, ErrForbidden
	}
	var current string
	err = d.directory(tx).QueryRowContext(ctx, `SELECT role FROM membres_exploitation WHERE exploitation_id=$1 AND compte_id=$2 AND revoked_at IS NULL`, ws, a.ID).Scan(&current)
	if err == nil {
		return 0, ErrConflict
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return 0, err
	}
	// Qualified identifier built only from a server-generated validated schema.
	var actor int64
	if err = d.directory(tx).QueryRowContext(ctx, "INSERT INTO "+pq.QuoteIdentifier(schema)+".utilisateurs(nom,pin_hash) VALUES($1,'disabled') RETURNING id", a.Nom).Scan(&actor); err != nil {
		return 0, err
	}
	_, err = d.directory(tx).ExecContext(ctx, `INSERT INTO membres_exploitation(exploitation_id,compte_id,role,acteur_id) VALUES($1,$2,'viewer',$3) ON CONFLICT(exploitation_id,compte_id) DO UPDATE SET acteur_id=EXCLUDED.acteur_id,revoked_at=NULL WHERE membres_exploitation.role='viewer'`, ws, a.ID, actor)
	if err != nil {
		return 0, err
	}
	_, err = d.directory(tx).ExecContext(ctx, `UPDATE invitations_exploitation SET used_at=now() WHERE id=$1`, id)
	return ws, err
}
func (d *DB) Accept(ctx context.Context, token, code string) (Auth, error) {
	var out Auth
	err := d.Tx(ctx, func(tx *sql.Tx) error {
		a, err := d.loadAuth(ctx, tx, token, false)
		if err != nil {
			return err
		}
		ws, err := d.acceptInvite(ctx, tx, a.Account, code)
		if err != nil {
			return err
		}
		out, err = d.issue(ctx, tx, a.Account.ID, ws)
		if err != nil {
			return err
		}
		_, err = d.directory(tx).ExecContext(ctx, `DELETE FROM sessions_exploitation WHERE token_hash=$1`, hash(token))
		return err
	})
	return out, err
}
func (d *DB) Invitations(ctx context.Context, token string) ([]Invitation, error) {
	result := []Invitation{}
	err := d.Tx(ctx, func(tx *sql.Tx) error {
		a, err := d.loadAuth(ctx, tx, token, true)
		if err != nil {
			return err
		}
		if err = owner(a); err != nil {
			return err
		}
		rows, err := d.directory(tx).QueryContext(ctx, `SELECT id,email,expires_at,CASE WHEN used_at IS NOT NULL THEN 'used' WHEN revoked_at IS NOT NULL THEN 'revoked' WHEN expires_at<=now() THEN 'expired' ELSE 'pending' END FROM invitations_exploitation WHERE exploitation_id=$1 ORDER BY id DESC LIMIT 200`, a.Workspace.ID)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var i Invitation
			if err := rows.Scan(&i.ID, &i.Email, &i.Expires, &i.Status); err != nil {
				return err
			}
			result = append(result, i)
		}
		return rows.Err()
	})
	return result, err
}
func (d *DB) Members(ctx context.Context, token string) ([]Member, error) {
	result := []Member{}
	err := d.Tx(ctx, func(tx *sql.Tx) error {
		a, err := d.loadAuth(ctx, tx, token, true)
		if err != nil {
			return err
		}
		if err = owner(a); err != nil {
			return err
		}
		rows, err := d.directory(tx).QueryContext(ctx, `SELECT c.id,c.nom,c.email,m.role FROM membres_exploitation m JOIN comptes c ON c.id=m.compte_id WHERE m.exploitation_id=$1 AND m.revoked_at IS NULL ORDER BY (m.role='owner') DESC,c.id`, a.Workspace.ID)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var m Member
			if err := rows.Scan(&m.ID, &m.Nom, &m.Email, &m.Role); err != nil {
				return err
			}
			result = append(result, m)
		}
		return rows.Err()
	})
	return result, err
}
func (d *DB) RevokeInvitation(ctx context.Context, token string, id int64) error {
	return d.Tx(ctx, func(tx *sql.Tx) error {
		a, err := d.loadAuth(ctx, tx, token, true)
		if err != nil {
			return err
		}
		if err = owner(a); err != nil {
			return err
		}
		res, err := d.directory(tx).ExecContext(ctx, `UPDATE invitations_exploitation SET revoked_at=now() WHERE id=$1 AND exploitation_id=$2 AND used_at IS NULL AND revoked_at IS NULL`, id, a.Workspace.ID)
		if err != nil {
			return err
		}
		n, _ := res.RowsAffected()
		if n != 1 {
			return ErrInvalid
		}
		return nil
	})
}
func (d *DB) RevokeMember(ctx context.Context, token string, id int64) error {
	return d.Tx(ctx, func(tx *sql.Tx) error {
		a, err := d.loadAuth(ctx, tx, token, true)
		if err != nil {
			return err
		}
		if err = owner(a); err != nil {
			return err
		}
		res, err := d.directory(tx).ExecContext(ctx, `UPDATE membres_exploitation SET revoked_at=now() WHERE compte_id=$1 AND exploitation_id=$2 AND role='viewer' AND revoked_at IS NULL`, id, a.Workspace.ID)
		if err != nil {
			return err
		}
		n, _ := res.RowsAffected()
		if n != 1 {
			return ErrInvalid
		}
		_, err = d.directory(tx).ExecContext(ctx, `DELETE FROM sessions_exploitation WHERE compte_id=$1 AND exploitation_id=$2`, id, a.Workspace.ID)
		return err
	})
}
func (d *DB) CheckTenancy(ctx context.Context) error {
	var ok bool
	if err := d.directory(d.db).QueryRowContext(ctx, `SELECT has_database_privilege(current_user,current_database(),'CREATE') AND to_regclass($1) IS NOT NULL`, pq.QuoteIdentifier(d.registry)+".exploitations").Scan(&ok); err != nil {
		return err
	}
	if !ok {
		return fmt.Errorf("migration 009 or database CREATE privilege missing")
	}
	return nil
}
func NormalizeEmail(email string) string { return strings.ToLower(strings.TrimSpace(email)) }
