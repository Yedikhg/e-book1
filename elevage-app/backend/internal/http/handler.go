package http

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/yedikhg/elevage-app/internal/service"
	"github.com/yedikhg/elevage-app/internal/store"
)

type Handler struct {
	svc       *service.Service
	logger    *slog.Logger
	limiter   authLimit
	authSlots chan struct{}
}

func New(svc *service.Service, logger *slog.Logger) *Handler {
	return &Handler{svc: svc, logger: logger, authSlots: make(chan struct{}, 4)}
}

func (h *Handler) Routes() http.Handler {
	mux := http.NewServeMux()

	// Auth and membership directory (no business data exposed).
	mux.HandleFunc("POST /api/auth/register", h.register)
	mux.HandleFunc("POST /api/auth/login", h.login)
	mux.HandleFunc("GET /api/auth/me", h.me)
	mux.HandleFunc("POST /api/auth/logout", h.logout)
	mux.HandleFunc("POST /api/auth/switch", h.switchWorkspace)
	mux.HandleFunc("GET /api/auth/invitations", h.invitations)
	mux.HandleFunc("POST /api/auth/invitations", h.invite)
	mux.HandleFunc("POST /api/auth/invitations/accept", h.accept)
	mux.HandleFunc("POST /api/auth/invitations/{id}/revoke", h.revokeInvitation)
	mux.HandleFunc("GET /api/auth/members", h.members)
	mux.HandleFunc("POST /api/auth/members/{id}/revoke", h.revokeMember)

	// Arrivages
	mux.HandleFunc("GET /api/arrivages", h.listerArrivages)
	mux.HandleFunc("POST /api/arrivages", h.creerArrivage)
	mux.HandleFunc("GET /api/arrivages/{id}/etat", h.etatArrivage)

	// Conduite et suivi financier des lots
	mux.HandleFunc("GET /api/arrivages/{id}/depenses", h.listerDepenses)
	mux.HandleFunc("POST /api/arrivages/{id}/depenses", h.ajouterDepense)
	mux.HandleFunc("GET /api/arrivages/{id}/journal", h.listerJournal)
	mux.HandleFunc("POST /api/arrivages/{id}/journal", h.ajouterJournal)
	mux.HandleFunc("POST /api/arrivages/{id}/sorties", h.ajouterSortie)
	mux.HandleFunc("GET /api/rapports/lots", h.rapportsLots)

	// Mortalités
	mux.HandleFunc("POST /api/arrivages/{id}/mortalites", h.enregistrerMortalite)

	// Ventes
	mux.HandleFunc("GET /api/ventes", h.listerVentes)
	mux.HandleFunc("GET /api/ventes/{id}", h.obtenirVente)
	mux.HandleFunc("POST /api/arrivages/{id}/ventes", h.enregistrerVente)

	// Paiements
	mux.HandleFunc("POST /api/ventes/{id}/paiements", h.enregistrerPaiement)

	// Corrections
	mux.HandleFunc("POST /api/corrections", h.annulerMouvement)

	// Référentiels
	mux.HandleFunc("GET /api/proprietaires", h.listerProprietaires)
	mux.HandleFunc("POST /api/proprietaires", h.creerProprietaire)
	mux.HandleFunc("GET /api/clients", h.listerClients)
	mux.HandleFunc("POST /api/clients", h.creerClient)

	// Santé
	mux.HandleFunc("GET /api/sante", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if h.svc.Ping(ctx) != nil {
			repondreJSON(w, 503, map[string]string{"statut": "indisponible"})
			return
		}
		repondreJSON(w, 200, map[string]string{"statut": "ok"})
	})

	return corsMiddleware(h.auth(h.withMutation(mux)))
}

// --- Helpers ---

func repondreJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func erreurJSON(w http.ResponseWriter, code int, msg string) {
	repondreJSON(w, code, map[string]string{"erreur": msg})
}

func lireJSON(r *http.Request, v any) error {
	r.Body = http.MaxBytesReader(nil, r.Body, 1<<20)
	return json.NewDecoder(r.Body).Decode(v)
}

func idDepuisURL(r *http.Request, segment string) (int64, bool) {
	s := r.PathValue(segment)
	id, err := strconv.ParseInt(s, 10, 64)
	return id, err == nil && id > 0
}

// idUtilisateur lit l'id de l'utilisateur depuis le header X-User-ID.
// Pour une vraie auth, remplacer par JWT.
func idUtilisateur(r *http.Request) (int64, bool) {
	s := r.Header.Get("X-User-ID")
	if s == "" {
		return 0, false
	}
	id, err := strconv.ParseInt(strings.TrimSpace(s), 10, 64)
	return id, err == nil && id > 0
}

// codeErreurService traduit une erreur service en code HTTP.
func codeErreurService(err error) int {
	switch {
	case errors.Is(err, store.ErrLotAbsent),
		errors.Is(err, service.ErrArrivageInconnu),
		errors.Is(err, service.ErrVenteIntrouvable),
		errors.Is(err, service.ErrMouvementIntrouvable),
		errors.Is(err, service.ErrUtilisateurInconnu):
		return http.StatusNotFound
	case errors.Is(err, service.ErrSaisieExploitation),
		errors.Is(err, service.ErrReferenceInvalide),
		errors.Is(err, service.ErrDateInvalide),
		errors.Is(err, service.ErrPrixInvalide),
		errors.Is(err, service.ErrModePaiementInvalide),
		errors.Is(err, service.ErrCorrectionVente),
		errors.Is(err, service.ErrNombreInvalide),
		errors.Is(err, service.ErrPlusDeMortsQueDeVivantes),
		errors.Is(err, service.ErrSommeParts),
		errors.Is(err, service.ErrPaiementExcessif),
		errors.Is(err, service.ErrPINInvalide):
		return http.StatusUnprocessableEntity
	default:
		return http.StatusInternalServerError
	}
}

func corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		allowed := []string{"http://localhost:5173", "http://127.0.0.1:5173", "https://elevage-demo-frontend.onrender.com", "https://elevage-demo-web.onrender.com"}
		allowed = append(allowed, strings.Split(os.Getenv("ELEVAGE_ALLOWED_ORIGINS"), ",")...)
		if origin != "" {
			found := false
			for _, candidate := range allowed {
				if origin == strings.TrimSpace(candidate) {
					found = true
					break
				}
			}
			if !found {
				erreurJSON(w, 403, "origine non autorisée")
				return
			}
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Add("Vary", "Origin")
		}
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, X-User-ID, Idempotency-Key, Authorization")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// The business router cannot execute outside an authenticated tenant transaction.
func (h *Handler) auth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if r.URL.Path == "/api/sante" && r.Method == "GET" || strings.HasPrefix(r.URL.Path, "/api/auth/") {
			next.ServeHTTP(w, r)
			return
		}
		t := token(r)
		if t == "" || h.svc == nil {
			erreurJSON(w, 401, "authentification requise")
			return
		}
		response := &memoResponse{h: make(http.Header)}
		err := h.svc.Directory().Scope(r.Context(), t, func(ctx context.Context, a store.Auth) error {
			if a.Workspace.Role != "owner" && r.Method != "GET" {
				erreurJSON(response, 403, "Accès en lecture seule")
				return errRollback
			}
			req := r.WithContext(ctx)
			req.Header = req.Header.Clone()
			req.Header.Set("X-User-ID", strconv.FormatInt(a.Workspace.Acteur, 10))
			next.ServeHTTP(response, req)
			if response.status >= 400 {
				return errRollback
			}
			return nil
		})
		if err != nil && !errors.Is(err, errRollback) {
			authError(h, w, err)
			return
		}
		for k, vs := range response.Header() {
			for _, v := range vs {
				w.Header().Add(k, v)
			}
		}
		if response.status == 0 {
			response.status = 500
		}
		w.WriteHeader(response.status)
		_, _ = w.Write(response.body.Bytes())
	})
}

func (h *Handler) erreurService(w http.ResponseWriter, err error) {
	code := codeErreurService(err)
	if code >= 500 {
		h.logger.Error("erreur service", "err", err)
		erreurJSON(w, code, "erreur interne")
		return
	}
	erreurJSON(w, code, err.Error())
}
