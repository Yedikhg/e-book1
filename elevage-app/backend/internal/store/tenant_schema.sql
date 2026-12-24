-- Migration 001 : schéma initial
-- Tous les montants en centimes (integers), jamais de flottant.

CREATE TABLE utilisateurs (
    id        BIGSERIAL PRIMARY KEY,
    nom       TEXT NOT NULL,
    pin_hash  TEXT NOT NULL,
    cree_le   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE proprietaires (
    id      BIGSERIAL PRIMARY KEY,
    nom     TEXT NOT NULL UNIQUE,
    cree_le TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE clients (
    id        BIGSERIAL PRIMARY KEY,
    nom       TEXT NOT NULL,
    telephone TEXT,
    cree_le   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Un arrivage physique de bêtes, reçu à une date donnée.
-- Plusieurs propriétaires peuvent se partager un même arrivage.
CREATE TABLE arrivages (
    id               BIGSERIAL PRIMARY KEY,
    recu_le          DATE NOT NULL,
    effectif_initial INTEGER NOT NULL CHECK (effectif_initial > 0),
    prix_unitaire_cts BIGINT NOT NULL CHECK (prix_unitaire_cts >= 0),
    notes            TEXT,
    cree_le          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- La part de chaque propriétaire dans un arrivage.
-- La somme des effectif_initial de toutes les parts d'un arrivage
-- doit égaler l'effectif_initial de l'arrivage.
CREATE TABLE parts (
    arrivage_id      BIGINT NOT NULL REFERENCES arrivages(id),
    proprietaire_id  BIGINT NOT NULL REFERENCES proprietaires(id),
    effectif_initial INTEGER NOT NULL CHECK (effectif_initial > 0),
    PRIMARY KEY (arrivage_id, proprietaire_id)
);

-- Journal immuable de tout ce qui fait sortir une bête.
-- Une erreur se corrige par un mouvement d'annulation (annule_id rempli),
-- jamais par un UPDATE.
CREATE TYPE mouvement_type AS ENUM (
    'mortalite', 'vente', 'don', 'consommation'
);

CREATE TABLE mouvements (
    id           BIGSERIAL PRIMARY KEY,
    arrivage_id  BIGINT NOT NULL REFERENCES arrivages(id),
    type         mouvement_type NOT NULL,
    survenu_le   DATE NOT NULL,
    nombre       INTEGER NOT NULL CHECK (nombre > 0),
    saisi_par    BIGINT NOT NULL REFERENCES utilisateurs(id),
    annule_id    BIGINT REFERENCES mouvements(id),
    cree_le      TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- Un mouvement d'annulation ne peut pas s'annuler lui-même.
    CONSTRAINT annulation_coherente CHECK (annule_id != id)
);

-- Une vente : le nombre de bêtes, le prix négocié, le total en centimes.
-- Lié à un mouvement de type 'vente'.
CREATE TABLE ventes (
    id           BIGSERIAL PRIMARY KEY,
    mouvement_id BIGINT NOT NULL UNIQUE REFERENCES mouvements(id),
    client_id    BIGINT REFERENCES clients(id),
    nombre       INTEGER NOT NULL CHECK (nombre > 0),
    prix_unit_cts BIGINT NOT NULL CHECK (prix_unit_cts >= 0),
    total_cts    BIGINT NOT NULL CHECK (total_cts >= 0),
    cree_le      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Dépenses rattachées à un arrivage (nourriture, médicaments, eau, etc.)
CREATE TABLE depenses (
    id           BIGSERIAL PRIMARY KEY,
    arrivage_id  BIGINT NOT NULL REFERENCES arrivages(id),
    libelle      TEXT NOT NULL,
    montant_cts  BIGINT NOT NULL CHECK (montant_cts > 0),
    engagee_le   DATE NOT NULL,
    saisi_par    BIGINT NOT NULL REFERENCES utilisateurs(id),
    cree_le      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Paiements reçus sur une vente (une ligne par tranche, jamais de booléen "payé").
-- Le reste dû = total_cts - SUM(montant_cts) des paiements confirmés.
CREATE TYPE paiement_statut AS ENUM ('en_attente', 'confirme', 'rejete');

CREATE TABLE paiements (
    id          BIGSERIAL PRIMARY KEY,
    vente_id    BIGINT NOT NULL REFERENCES ventes(id),
    montant_cts BIGINT NOT NULL CHECK (montant_cts > 0),
    recu_le     DATE NOT NULL,
    statut      paiement_statut NOT NULL DEFAULT 'confirme',
    reference   TEXT,
    saisi_par   BIGINT NOT NULL REFERENCES utilisateurs(id),
    cree_le     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index pour les requêtes fréquentes
CREATE INDEX idx_mouvements_arrivage ON mouvements(arrivage_id);
CREATE INDEX idx_depenses_arrivage ON depenses(arrivage_id);
CREATE INDEX idx_ventes_mouvement ON ventes(mouvement_id);
CREATE INDEX idx_paiements_vente ON paiements(vente_id);
CREATE INDEX idx_parts_arrivage ON parts(arrivage_id);
-- Migration 002 : vues calculées
-- Ces vues ne stockent rien — elles recalculent à chaque appel.
-- Un chiffre recalculable ne se stocke jamais.

-- Effectif courant d'un arrivage : bêtes initiales moins les mouvements valides.
-- Un mouvement est exclu s'il est annulé (quelqu'un référence son id dans annule_id)
-- ou s'il est lui-même une annulation (annule_id IS NOT NULL).
CREATE OR REPLACE VIEW effectif_courant AS
SELECT
    a.id AS arrivage_id,
    a.effectif_initial,
    a.effectif_initial - COALESCE(SUM(m.nombre), 0) AS vivantes
FROM arrivages a
LEFT JOIN mouvements m ON m.arrivage_id = a.id
    AND m.annule_id IS NULL
    AND NOT EXISTS (
        SELECT 1 FROM mouvements c WHERE c.annule_id = m.id
    )
GROUP BY a.id, a.effectif_initial;

-- Coût total investi dans un arrivage (achat + dépenses).
CREATE OR REPLACE VIEW cout_total_arrivage AS
SELECT
    a.id AS arrivage_id,
    a.effectif_initial * a.prix_unitaire_cts AS cout_achat_cts,
    COALESCE(SUM(d.montant_cts), 0) AS cout_depenses_cts,
    a.effectif_initial * a.prix_unitaire_cts + COALESCE(SUM(d.montant_cts), 0) AS cout_total_cts
FROM arrivages a
LEFT JOIN depenses d ON d.arrivage_id = a.id
GROUP BY a.id, a.effectif_initial, a.prix_unitaire_cts;

-- Reste à payer sur chaque vente : total moins les paiements confirmés.
CREATE OR REPLACE VIEW reste_a_payer AS
SELECT
    v.id AS vente_id,
    v.mouvement_id,
    v.client_id,
    v.total_cts,
    COALESCE(SUM(p.montant_cts) FILTER (WHERE p.statut = 'confirme'), 0) AS paye_cts,
    v.total_cts - COALESCE(SUM(p.montant_cts) FILTER (WHERE p.statut = 'confirme'), 0) AS reste_cts
FROM ventes v
LEFT JOIN paiements p ON p.vente_id = v.id
GROUP BY v.id, v.mouvement_id, v.client_id, v.total_cts;

-- Répartition des bêtes vivantes par propriétaire, pour un arrivage.
-- Le prorata utilise FLOOR ; le reste d'arrondi est assigné au plus grand propriétaire
-- dans le code Go (pas en SQL, car SQL ne peut pas trier et distribuer atomiquement).
CREATE OR REPLACE VIEW repartition_par_part AS
WITH vivantes AS (
    SELECT arrivage_id, vivantes
    FROM effectif_courant
)
SELECT
    p.arrivage_id,
    p.proprietaire_id,
    pr.nom AS proprietaire_nom,
    p.effectif_initial AS part_initiale,
    a.effectif_initial AS total_initial,
    v.vivantes AS total_vivantes,
    FLOOR(p.effectif_initial::numeric / a.effectif_initial * v.vivantes)::integer AS vivantes_part
FROM parts p
JOIN arrivages a ON a.id = p.arrivage_id
JOIN proprietaires pr ON pr.id = p.proprietaire_id
JOIN vivantes v ON v.arrivage_id = a.id;
-- Existing records retain unknown metadata instead of inventing historical values.
ALTER TABLE ventes ADD COLUMN notes TEXT NOT NULL DEFAULT '';
ALTER TABLE paiements ADD COLUMN mode_paiement TEXT;
ALTER TABLE paiements ADD CONSTRAINT paiement_mode_valide CHECK (
  mode_paiement IS NULL OR mode_paiement IN ('especes','mobile_money','virement','cheque')
);
CREATE TABLE operations_idempotentes (
  utilisateur_id BIGINT NOT NULL REFERENCES utilisateurs(id),
  cle TEXT NOT NULL,
  empreinte TEXT NOT NULL,
  statut_http INTEGER,
  reponse BYTEA,
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (utilisateur_id, cle)
);
-- Registres de conduite et catégorie des dépenses. Migration additive.
ALTER TABLE depenses ADD COLUMN categorie text NOT NULL DEFAULT 'autre'
 CHECK (categorie IN ('aliment','soins','eau_energie','litiere','transport','main_oeuvre','equipement','autre'));

CREATE TABLE journal_elevage (
 id BIGSERIAL PRIMARY KEY,
 arrivage_id BIGINT NOT NULL REFERENCES arrivages(id),
 jour DATE NOT NULL,
 aliment_g BIGINT NOT NULL DEFAULT 0 CHECK (aliment_g BETWEEN 0 AND 1000000000),
 poids_moyen_g INTEGER NOT NULL DEFAULT 0 CHECK (poids_moyen_g BETWEEN 0 AND 100000),
 soins TEXT NOT NULL DEFAULT '' CHECK (char_length(soins)<=500),
 observations TEXT NOT NULL DEFAULT '' CHECK (char_length(observations)<=1000),
 saisi_par BIGINT NOT NULL REFERENCES utilisateurs(id),
 cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
 CHECK (aliment_g>0 OR poids_moyen_g>0 OR length(soins)>0 OR length(observations)>0)
);
CREATE INDEX journal_elevage_lot_date ON journal_elevage(arrivage_id, jour DESC, id DESC);
