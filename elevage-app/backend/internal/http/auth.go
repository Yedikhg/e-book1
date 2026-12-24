package http

import (
	"errors"
	"github.com/yedikhg/elevage-app/internal/store"
	"net/http"
	"net/mail"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

func token(r *http.Request) string {
	v := r.Header.Get("Authorization")
	if !strings.HasPrefix(v, "Bearer ") {
		return ""
	}
	return strings.TrimPrefix(v, "Bearer ")
}
func authError(h *Handler, w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, store.ErrUnauthorized):
		erreurJSON(w, 401, "Session invalide ou identifiants incorrects")
	case errors.Is(err, store.ErrForbidden):
		erreurJSON(w, 403, "Accès non autorisé")
	case errors.Is(err, store.ErrInvalid):
		erreurJSON(w, 422, "Informations ou invitation invalides")
	case errors.Is(err, store.ErrConflict):
		erreurJSON(w, 409, "Impossible de créer ce compte ou cette invitation")
	default:
		h.logger.Error("auth failure", "err", err)
		erreurJSON(w, 500, "Service temporairement indisponible")
	}
}
func validEmail(s string) bool {
	a, err := mail.ParseAddress(s)
	return err == nil && a.Address == s && len(s) <= 254
}
func passwordOK(s string) bool { return len(s) >= 12 && len(s) <= 72 }

type authLimit struct {
	mu      sync.Mutex
	entries map[string]attempt
}
type attempt struct {
	count int
	until time.Time
}

// Bound expensive password hashing and retries per identifier; no forwarded-IP
// spoofing used. Entries expire and the map is capped.
func (l *authLimit) allow(key string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	if l.entries == nil {
		l.entries = map[string]attempt{}
	}
	for k, v := range l.entries {
		if now.After(v.until) {
			delete(l.entries, k)
		}
	}
	if len(l.entries) >= 10000 {
		return false
	}
	v := l.entries[key]
	if v.until.IsZero() {
		v.until = now.Add(time.Minute)
	}
	if v.count >= 8 {
		return false
	}
	v.count++
	l.entries[key] = v
	return true
}
func (h *Handler) register(w http.ResponseWriter, r *http.Request) {
	var q struct{ Nom, Email, Password, Exploitation, Invitation string }
	if err := lireJSON(r, &q); err != nil {
		erreurJSON(w, 400, "JSON invalide")
		return
	}
	q.Nom = strings.TrimSpace(q.Nom)
	q.Email = store.NormalizeEmail(q.Email)
	q.Exploitation = strings.TrimSpace(q.Exploitation)
	q.Invitation = strings.TrimSpace(q.Invitation)
	if q.Nom == "" || utf8.RuneCountInString(q.Nom) > 120 || !validEmail(q.Email) || !passwordOK(q.Password) || (q.Invitation == "" && (q.Exploitation == "" || utf8.RuneCountInString(q.Exploitation) > 160)) {
		erreurJSON(w, 422, "Nom, email, exploitation et mot de passe (12 à 72 octets) requis")
		return
	}
	if !h.limiter.allow("register:" + q.Email) {
		erreurJSON(w, 429, "Réessayez plus tard")
		return
	}
	// Bound aggregate expensive signup concurrency too.
	select {
	case h.authSlots <- struct{}{}:
		defer func() { <-h.authSlots }()
	default:
		erreurJSON(w, 429, "Réessayez plus tard")
		return
	}
	a, err := h.svc.Directory().Register(r.Context(), q.Nom, q.Email, q.Password, q.Exploitation, q.Invitation)
	if err != nil {
		authError(h, w, err)
		return
	}
	repondreJSON(w, 201, a)
}
func (h *Handler) login(w http.ResponseWriter, r *http.Request) {
	var q struct{ Email, Password string }
	if err := lireJSON(r, &q); err != nil {
		erreurJSON(w, 400, "JSON invalide")
		return
	}
	q.Email = store.NormalizeEmail(q.Email)
	if !validEmail(q.Email) || !passwordOK(q.Password) {
		erreurJSON(w, 401, "Identifiants incorrects")
		return
	}
	if !h.limiter.allow("login:" + q.Email) {
		erreurJSON(w, 429, "Réessayez plus tard")
		return
	}
	select {
	case h.authSlots <- struct{}{}:
		defer func() { <-h.authSlots }()
	default:
		erreurJSON(w, 429, "Réessayez plus tard")
		return
	}
	a, err := h.svc.Directory().Login(r.Context(), q.Email, q.Password)
	if err != nil {
		authError(h, w, err)
		return
	}
	repondreJSON(w, 200, a)
}
func (h *Handler) me(w http.ResponseWriter, r *http.Request) {
	a, err := h.svc.Directory().Me(r.Context(), token(r))
	if err != nil {
		authError(h, w, err)
		return
	}
	repondreJSON(w, 200, a)
}
func (h *Handler) logout(w http.ResponseWriter, r *http.Request) {
	err := h.svc.Directory().Logout(r.Context(), token(r))
	if err != nil {
		authError(h, w, err)
		return
	}
	repondreJSON(w, 200, map[string]string{"status": "ok"})
}
func (h *Handler) switchWorkspace(w http.ResponseWriter, r *http.Request) {
	var q struct {
		Workspace int64 `json:"workspace_id"`
	}
	if err := lireJSON(r, &q); err != nil || q.Workspace <= 0 {
		erreurJSON(w, 400, "Exploitation invalide")
		return
	}
	a, err := h.svc.Directory().Switch(r.Context(), token(r), q.Workspace)
	if err != nil {
		authError(h, w, err)
		return
	}
	repondreJSON(w, 200, a)
}
func (h *Handler) invite(w http.ResponseWriter, r *http.Request) {
	var q struct{ Email string }
	if err := lireJSON(r, &q); err != nil {
		erreurJSON(w, 400, "JSON invalide")
		return
	}
	q.Email = store.NormalizeEmail(q.Email)
	if !validEmail(q.Email) {
		erreurJSON(w, 422, "Email invalide")
		return
	}
	a, err := h.svc.Directory().Invite(r.Context(), token(r), q.Email)
	if err != nil {
		authError(h, w, err)
		return
	}
	repondreJSON(w, 201, a)
}
func (h *Handler) accept(w http.ResponseWriter, r *http.Request) {
	var q struct{ Code string }
	if err := lireJSON(r, &q); err != nil {
		erreurJSON(w, 400, "JSON invalide")
		return
	}
	a, err := h.svc.Directory().Accept(r.Context(), token(r), strings.TrimSpace(q.Code))
	if err != nil {
		authError(h, w, err)
		return
	}
	repondreJSON(w, 200, a)
}
func (h *Handler) invitations(w http.ResponseWriter, r *http.Request) {
	a, err := h.svc.Directory().Invitations(r.Context(), token(r))
	if err != nil {
		authError(h, w, err)
		return
	}
	repondreJSON(w, 200, a)
}
func (h *Handler) members(w http.ResponseWriter, r *http.Request) {
	a, err := h.svc.Directory().Members(r.Context(), token(r))
	if err != nil {
		authError(h, w, err)
		return
	}
	repondreJSON(w, 200, a)
}
func (h *Handler) revokeInvitation(w http.ResponseWriter, r *http.Request) {
	id, ok := idDepuisURL(r, "id")
	if !ok {
		erreurJSON(w, 400, "id invalide")
		return
	}
	err := h.svc.Directory().RevokeInvitation(r.Context(), token(r), id)
	if err != nil {
		authError(h, w, err)
		return
	}
	repondreJSON(w, 200, map[string]string{"status": "ok"})
}
func (h *Handler) revokeMember(w http.ResponseWriter, r *http.Request) {
	id, ok := idDepuisURL(r, "id")
	if !ok {
		erreurJSON(w, 400, "id invalide")
		return
	}
	err := h.svc.Directory().RevokeMember(r.Context(), token(r), id)
	if err != nil {
		authError(h, w, err)
		return
	}
	repondreJSON(w, 200, map[string]string{"status": "ok"})
}
