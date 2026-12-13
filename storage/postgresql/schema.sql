-- Optional storage layout for pertempora 0.0.1. Use a fresh schema.
BEGIN;

CREATE SCHEMA pertempora_reference;

CREATE TABLE pertempora_reference.datasets (
    dataset_id text PRIMARY KEY,
    -- The portable envelope without its record and definition arrays.
    envelope jsonb NOT NULL CHECK (jsonb_typeof(envelope) = 'object'),
    specification_version text GENERATED ALWAYS AS (envelope ->> 'specificationVersion') STORED NOT NULL,
    CHECK (NOT (envelope ?| ARRAY['records', 'typeDefinitions']))
);

CREATE TABLE pertempora_reference.records (
    dataset_id text NOT NULL REFERENCES pertempora_reference.datasets ON DELETE CASCADE,
    ordinal bigint NOT NULL CHECK (ordinal >= 0),
    payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
    record_id text GENERATED ALWAYS AS (payload ->> 'id') STORED,
    kind text GENERATED ALWAYS AS (payload ->> 'kind') STORED NOT NULL,
    subject_id text GENERATED ALWAYS AS (
        CASE WHEN payload ->> 'kind' = 'observation' THEN payload ->> 'subjectId' END
    ) STORED,
    type_id text GENERATED ALWAYS AS (payload #>> '{type,id}') STORED,
    type_version text GENERATED ALWAYS AS (payload #>> '{type,version}') STORED,
    scenario_id text GENERATED ALWAYS AS (payload ->> 'scenarioId') STORED,
    PRIMARY KEY (dataset_id, record_id),
    UNIQUE (dataset_id, ordinal)
);

CREATE INDEX records_subject_idx ON pertempora_reference.records (dataset_id, subject_id)
    WHERE subject_id IS NOT NULL;
CREATE INDEX records_type_idx ON pertempora_reference.records (dataset_id, type_id, type_version)
    WHERE type_id IS NOT NULL;
CREATE INDEX records_kind_idx ON pertempora_reference.records (dataset_id, kind);
CREATE INDEX records_scenario_idx ON pertempora_reference.records (dataset_id, scenario_id)
    WHERE scenario_id IS NOT NULL;

CREATE TABLE pertempora_reference.type_definitions (
    dataset_id text NOT NULL REFERENCES pertempora_reference.datasets ON DELETE CASCADE,
    ordinal bigint NOT NULL CHECK (ordinal >= 0),
    payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
    type_id text GENERATED ALWAYS AS (payload ->> 'id') STORED,
    type_version text GENERATED ALWAYS AS (payload ->> 'version') STORED,
    PRIMARY KEY (dataset_id, type_id, type_version),
    UNIQUE (dataset_id, ordinal)
);

CREATE TABLE pertempora_reference.record_references (
    dataset_id text NOT NULL,
    from_id text NOT NULL,
    to_id text NOT NULL,
    kind text NOT NULL,
    qualifier text NOT NULL DEFAULT '',
    PRIMARY KEY (dataset_id, from_id, to_id, kind, qualifier)
    -- The source is supplied by the records trigger. Targets can be external.
);

CREATE INDEX references_target_idx
    ON pertempora_reference.record_references (dataset_id, to_id, kind, from_id);

CREATE FUNCTION pertempora_reference.keep_record_key()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF (OLD.dataset_id, OLD.record_id) IS DISTINCT FROM (NEW.dataset_id, NEW.payload ->> 'id') THEN
        RAISE EXCEPTION 'A record cannot change its dataset or ID';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER keep_record_key
    BEFORE UPDATE OF payload, dataset_id ON pertempora_reference.records
    FOR EACH ROW EXECUTE FUNCTION pertempora_reference.keep_record_key();

-- Project references once per statement using the affected rows as a relation.
-- Disable JIT for this trigger: planner estimates for JSON expansion can be much larger than the emitted index.
CREATE FUNCTION pertempora_reference.index_record_references()
RETURNS trigger LANGUAGE plpgsql SET jit = off AS $$
BEGIN
    IF TG_OP = 'TRUNCATE' THEN
        TRUNCATE pertempora_reference.record_references;
        RETURN NULL;
    END IF;
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        DELETE FROM pertempora_reference.record_references AS ref
        USING replaced AS old_record
        WHERE (ref.dataset_id, ref.from_id) = (old_record.dataset_id, old_record.record_id);
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN NULL;
    END IF;

    INSERT INTO pertempora_reference.record_references (dataset_id, from_id, to_id, kind, qualifier)
    WITH RECURSIVE values_to_visit(dataset_id, from_id, value) AS (
        SELECT dataset_id, record_id, payload -> 'value' FROM inserted
        WHERE kind = 'observation' AND payload #>> '{value,kind}' IN ('reference', 'structured')
        UNION ALL
        SELECT parent.dataset_id, parent.from_id, field.value
        FROM values_to_visit AS parent
        CROSS JOIN LATERAL jsonb_each(
            CASE WHEN parent.value ->> 'kind' = 'structured'
                AND jsonb_typeof(parent.value -> 'fields') = 'object'
            THEN parent.value -> 'fields' ELSE '{}'::jsonb END
        ) AS field
        WHERE field.value ->> 'kind' IN ('reference', 'structured')
    ), links(dataset_id, from_id, target, kind, qualifier) AS (
        SELECT dataset_id, record_id, payload -> 'subjectId', 'subject', ''
            FROM inserted WHERE kind = 'observation'
        UNION ALL SELECT r.dataset_id, r.record_id, item -> 'recordId', 'participant', item ->> 'role'
            FROM inserted AS r
            CROSS JOIN LATERAL jsonb_path_query(r.payload, 'strict $.participants[*]', '{}'::jsonb, true) AS item
            WHERE r.kind IN ('occurrence', 'relationship')
        UNION ALL SELECT r.dataset_id, r.record_id, item -> 'recordId', 'lineage', item ->> 'relation'
            FROM inserted AS r
            CROSS JOIN LATERAL jsonb_path_query(r.payload, 'strict $.lineage[*]', '{}'::jsonb, true) AS item
        UNION ALL SELECT r.dataset_id, r.record_id, item, 'source', ''
            FROM inserted AS r
            CROSS JOIN LATERAL jsonb_path_query(r.payload, 'strict $.provenance.sourceIds[*]', '{}'::jsonb, true) AS item
        UNION ALL SELECT r.dataset_id, r.record_id, item, 'derived-from', ''
            FROM inserted AS r
            CROSS JOIN LATERAL jsonb_path_query(r.payload, 'strict $.provenance.derivedFrom[*]', '{}'::jsonb, true) AS item
        UNION ALL SELECT r.dataset_id, r.record_id, item, 'related', ''
            FROM inserted AS r
            CROSS JOIN LATERAL jsonb_path_query(r.payload, 'strict $.relatedRecordIds[*]', '{}'::jsonb, true) AS item
            WHERE r.kind IN ('occurrence', 'relationship')
        UNION ALL SELECT dataset_id, from_id, value -> 'recordId', 'value', ''
            FROM values_to_visit WHERE value ->> 'kind' = 'reference'
    )
    SELECT dataset_id, from_id, target #>> '{}', kind, COALESCE(qualifier, '')
    FROM links WHERE jsonb_typeof(target) = 'string'
    ON CONFLICT DO NOTHING;
    RETURN NULL;
END;
$$;

CREATE TRIGGER index_inserted_references
    AFTER INSERT ON pertempora_reference.records
    REFERENCING NEW TABLE AS inserted
    FOR EACH STATEMENT EXECUTE FUNCTION pertempora_reference.index_record_references();

CREATE TRIGGER index_updated_references
    AFTER UPDATE ON pertempora_reference.records
    REFERENCING NEW TABLE AS inserted OLD TABLE AS replaced
    FOR EACH STATEMENT EXECUTE FUNCTION pertempora_reference.index_record_references();

CREATE TRIGGER remove_deleted_references
    AFTER DELETE ON pertempora_reference.records
    REFERENCING OLD TABLE AS replaced
    FOR EACH STATEMENT EXECUTE FUNCTION pertempora_reference.index_record_references();

CREATE TRIGGER truncate_record_references
    AFTER TRUNCATE ON pertempora_reference.records
    FOR EACH STATEMENT EXECUTE FUNCTION pertempora_reference.index_record_references();

-- Direct history seeds. The caller can follow additional dependencies before evaluation.
CREATE FUNCTION pertempora_reference.subject_history(dataset text, subject text)
RETURNS SETOF pertempora_reference.records LANGUAGE sql STABLE AS $$
    SELECT * FROM pertempora_reference.records
        WHERE dataset_id = dataset AND record_id = subject
    UNION ALL
    SELECT * FROM pertempora_reference.records
        WHERE dataset_id = dataset AND subject_id = subject AND record_id <> subject
    UNION ALL
    SELECT r.* FROM pertempora_reference.records AS r
        WHERE r.dataset_id = dataset AND r.record_id <> subject AND EXISTS (
            SELECT 1 FROM pertempora_reference.record_references AS ref
            WHERE ref.dataset_id = dataset AND ref.to_id = subject
                AND ref.kind = 'participant' AND ref.from_id = r.record_id
        );
$$;

COMMIT;
