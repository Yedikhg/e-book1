package store

import (
	"context"
	"database/sql"
	"fmt"
	"github.com/lib/pq"
	"regexp"
	"strings"
)

type DB struct {
	db       *sql.DB
	registry string
}

func New(dsn string) (*DB, error) {
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		return nil, fmt.Errorf("ouvrir base: %w", err)
	}
	if err := db.Ping(); err != nil {
		return nil, fmt.Errorf("ping base: %w", err)
	}
	var registry string
	if err := db.QueryRow("SELECT current_schema()").Scan(&registry); err != nil || registry == "" {
		db.Close()
		return nil, fmt.Errorf("registry schema unavailable: %v", err)
	}
	return &DB{db: db, registry: registry}, nil
}

func (d *DB) Close() error {
	return d.db.Close()
}

// Tx exécute fn dans une transaction. Si fn retourne une erreur, la transaction
// est annulée ; sinon elle est validée.
type txKey struct{}

func (d *DB) Tx(ctx context.Context, fn func(*sql.Tx) error) error {
	if tx, ok := ctx.Value(txKey{}).(*sql.Tx); ok {
		return fn(tx)
	}
	tx, err := d.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("début transaction: %w", err)
	}
	defer tx.Rollback()
	if err := fn(tx); err != nil {
		_ = tx.Rollback()
		return err
	}
	return tx.Commit()
}

func (d *DB) DB() *sql.DB {
	return d.db
}

// Mutation performs every write, including the replay receipt, in one transaction.
func (d *DB) Mutation(ctx context.Context, fn func(context.Context, *sql.Tx) error) error {
	return d.DomainTx(ctx, func(tx *sql.Tx) error { return fn(ctx, tx) })
}

type queryer interface {
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
	QueryRowContext(context.Context, string, ...any) *sql.Row
	ExecContext(context.Context, string, ...any) (sql.Result, error)
}

func (d *DB) writer(ctx context.Context) queryer {
	if tx, ok := ctx.Value(txKey{}).(*sql.Tx); ok {
		return tx
	}
	panic("business query outside tenant scope")
}
func (d *DB) DomainTx(ctx context.Context, fn func(*sql.Tx) error) error {
	tx, ok := ctx.Value(txKey{}).(*sql.Tx)
	if !ok {
		return ErrForbidden
	}
	return fn(tx)
}

// The directory's schema is fixed when the database opens and never derived
// from user input or a tenant search_path. Qualify every directory relation.
var directoryRelation = regexp.MustCompile(`(?i)\b(FROM|JOIN|UPDATE|INSERT INTO|DELETE FROM)\s+(comptes|exploitations|membres_exploitation|sessions_exploitation|invitations_exploitation)\b`)

type directoryQuery struct {
	queryer
	schema string
}

func (d directoryQuery) qualify(sql string) string {
	return directoryRelation.ReplaceAllStringFunc(sql, func(m string) string {
		i := strings.LastIndex(m, " ")
		return m[:i+1] + pq.QuoteIdentifier(d.schema) + "." + pq.QuoteIdentifier(m[i+1:])
	})
}
func (d directoryQuery) QueryContext(ctx context.Context, q string, args ...any) (*sql.Rows, error) {
	return d.queryer.QueryContext(ctx, d.qualify(q), args...)
}
func (d directoryQuery) QueryRowContext(ctx context.Context, q string, args ...any) *sql.Row {
	return d.queryer.QueryRowContext(ctx, d.qualify(q), args...)
}
func (d directoryQuery) ExecContext(ctx context.Context, q string, args ...any) (sql.Result, error) {
	return d.queryer.ExecContext(ctx, d.qualify(q), args...)
}
func (d *DB) directory(q queryer) queryer { return directoryQuery{q, d.registry} }
