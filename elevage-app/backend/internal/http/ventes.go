package http

import (
	"net/http"
	"time"

	"github.com/yedikhg/elevage-app/internal/service"
)

type venteRequete struct {
	ClientID    *int64 `json:"client_id"`
	Nombre      int    `json:"nombre"`
	PrixUnitCts int64  `json:"prix_unitaire_cts"`
	EstCredit   *bool  `json:"est_credit"`
	DateVente   string `json:"date_vente"`
	Notes       string `json:"notes"`
}

func (h *Handler) listerVentes(w http.ResponseWriter, r *http.Request) {
	ventes, err := h.svc.ListerVentes(r.Context())
	if err != nil {
		erreurJSON(w, http.StatusInternalServerError, "erreur interne")
		return
	}
	if ventes == nil {
		repondreJSON(w, http.StatusOK, []any{})
		return
	}
	repondreJSON(w, http.StatusOK, ventes)
}

func (h *Handler) obtenirVente(w http.ResponseWriter, r *http.Request) {
	venteID, ok := idDepuisURL(r, "id")
	if !ok {
		erreurJSON(w, http.StatusBadRequest, "id invalide")
		return
	}
	v, err := h.svc.ObtenirVente(r.Context(), venteID)
	if err != nil {
		h.erreurService(w, err)
		return
	}
	repondreJSON(w, http.StatusOK, v)
}

func (h *Handler) enregistrerVente(w http.ResponseWriter, r *http.Request) {
	arrivageID, ok := idDepuisURL(r, "id")
	if !ok {
		erreurJSON(w, http.StatusBadRequest, "id invalide")
		return
	}
	userID, ok := idUtilisateur(r)
	if !ok {
		erreurJSON(w, http.StatusBadRequest, "utilisateur manquant")
		return
	}

	var req venteRequete
	if err := lireJSON(r, &req); err != nil {
		erreurJSON(w, http.StatusBadRequest, "JSON invalide")
		return
	}

	dateVente := time.Now().UTC()
	if req.DateVente != "" {
		parsed, err := time.Parse("2006-01-02", req.DateVente)
		if err != nil {
			erreurJSON(w, 400, "date de vente invalide")
			return
		}
		dateVente = parsed
	}
	if req.EstCredit != nil && *req.EstCredit && req.ClientID == nil {
		erreurJSON(w, 422, "client requis pour vente à crédit")
		return
	}
	var clientID *int64
	if req.EstCredit != nil && *req.EstCredit && req.ClientID != nil {
		clientID = req.ClientID
	}

	venteID, err := h.svc.EnregistrerVente(r.Context(), service.DemandeVente{
		ArrivageID:     arrivageID,
		ClientID:       clientID,
		Nombre:         req.Nombre,
		PrixUnitCts:    req.PrixUnitCts,
		ParUtilisateur: userID,
		DateVente:      dateVente,
		Notes:          req.Notes,
		Comptant:       req.EstCredit != nil && !*req.EstCredit,
	})
	if err != nil {
		h.erreurService(w, err)
		return
	}

	repondreJSON(w, http.StatusCreated, map[string]any{"vente_id": venteID, "date_vente": dateVente.Format("2006-01-02")})
}
