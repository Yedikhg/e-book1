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
