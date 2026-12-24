package http

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"io"
	"net/http"
	"regexp"
	"strings"
)

var cleValide = regexp.MustCompile("^[A-Za-z0-9_-]{1,128}$")
var errRollback = errors.New("response failure")

type memoResponse struct {
	h      http.Header
	status int
	body   bytes.Buffer
}

func (w *memoResponse) Header() http.Header { return w.h }
func (w *memoResponse) WriteHeader(s int) {
	if w.status == 0 {
		w.status = s
	}
}
func (w *memoResponse) Write(b []byte) (int, error) {
	if w.status == 0 {
		w.status = 200
	}
	return w.body.Write(b)
}
func (h *Handler) withMutation(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" || strings.HasPrefix(r.URL.Path, "/api/auth/") {
			next.ServeHTTP(w, r)
			return
		}
		key := r.Header.Get("Idempotency-Key")
		if key == "" {
			erreurJSON(w, 400, "Idempotency-Key requis")
			return
		}
		if !cleValide.MatchString(key) {
			erreurJSON(w, 400, "Idempotency-Key invalide")
			return
		}
		user, ok := idUtilisateur(r)
		if !ok {
			erreurJSON(w, 401, "utilisateur invalide")
			return
		}
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1<<20))
		if err != nil {
			erreurJSON(w, 413, "requête trop volumineuse")
			return
		}
		hash := sha256.Sum256([]byte(r.URL.Path + "\x00" + string(body)))
		digest := hex.EncodeToString(hash[:])
		response := &memoResponse{h: make(http.Header)}
		err = h.svc.Mutation(r.Context(), func(ctx context.Context, tx *sql.Tx) error {
			result, err := tx.ExecContext(ctx, `INSERT INTO operations_idempotentes(utilisateur_id,cle,empreinte) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, user, key, digest)
			if err != nil {
				return err
			}
			n, err := result.RowsAffected()
			if err != nil {
				return err
			}
			if n == 0 {
				var existing string
				var status int
				var data []byte
				if err := tx.QueryRowContext(ctx, `SELECT empreinte,statut_http,reponse FROM operations_idempotentes WHERE utilisateur_id=$1 AND cle=$2`, user, key).Scan(&existing, &status, &data); err != nil {
					return err
				}
				if existing != digest {
					erreurJSON(response, 409, "clé déjà utilisée pour une autre opération")
					return nil
				}
				response.Header().Set("Content-Type", "application/json")
				response.WriteHeader(status)
				response.Write(data)
				return nil
			}
			req := r.WithContext(ctx)
			req.Body = io.NopCloser(bytes.NewReader(body))
			next.ServeHTTP(response, req)
			if response.status == 0 {
				response.status = 200
			}
			if response.status >= 400 {
				return errRollback
			}
			_, err = tx.ExecContext(ctx, `UPDATE operations_idempotentes SET statut_http=$3,reponse=$4 WHERE utilisateur_id=$1 AND cle=$2`, user, key, response.status, response.body.Bytes())
			return err
		})
		if err != nil && !errors.Is(err, errRollback) {
			h.logger.Error("operation transaction failed", "err", err)
			erreurJSON(w, 500, "erreur interne")
			return
		}
		for k, vals := range response.Header() {
			for _, v := range vals {
				w.Header().Add(k, v)
			}
		}
		if response.status == 0 {
			response.status = 500
		}
		w.WriteHeader(response.status)
		w.Write(response.body.Bytes())
	})
}
func userHeaderValid(r *http.Request) bool {
	return strings.TrimSpace(r.Header.Get("X-User-ID")) == "" || strings.TrimSpace(r.Header.Get("X-User-ID")) == "1"
}
