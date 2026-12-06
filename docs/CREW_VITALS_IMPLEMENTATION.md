# Crew vitals implementation notes

These notes describe the vitals implementation currently present in the local
working tree. Committing this guide does not commit the associated application
changes or establish live interoperability with an external hospital system.

## Capture and access

The assigned ambulance crew manually enters measured SpO2, heart rate,
respiratory rate and temperature. Missing values remain missing. There is no
connected sensor integration or generated substitute measurement.

The shared input contract checks numeric bounds and measurement time. The API
checks crew assignment and rejects new readings after a response is closed.
Assigned hospital staff and authorized command staff can read the stored values;
citizens and unrelated teams cannot use these endpoints to access patient vitals.

## Durable write and duplicate protection

`apps/api/src/vitals.ts` stores a reading in PostgreSQL with the measurement time,
recording identity and manual-entry source. The incident/client-key combination
identifies a submission. Repeating the same submission does not create a second
reading; reusing the key for different content produces a conflict.

The database transaction records the reading and response history before optional
FHIR delivery. Notification failure or an unavailable FHIR server does not undo a
successful local write. The user interface distinguishes a measurement timestamp
from a general workspace sync timestamp.

## Optional FHIR adapter

`apps/api/src/vitals-fhir.ts` maps the reading to a Patient, an Encounter and only
the measured Observation resources. It uses FHIR R4, LOINC measurement codes and
UCUM units. Stable resource identifiers and PUT entries make retries target the
same resources instead of creating new identifiers each time.

The adapter submits a transaction and reads Observations back before marking a
reading delivered. Each save or explicit sync attempt processes at most one
pending reading. There is no continuous background delivery worker.

`HAPI_FHIR_URL` is optional and restricted to a local base URL. The adapter does
not match medical record numbers, merge external patient demographics or maintain
the Encounter lifecycle after admission and discharge. A running configured HAPI
server is required to test actual FHIR delivery; mocked adapter tests cannot
establish hospital integration or clinical interoperability.

## Verification boundaries

Relevant checks are in `tests/vitals.test.ts` and
`tests/vitals.integration.test.ts`. They cover contract/mapping behavior and
access, persistence and duplicate handling. Physical instrument accuracy and live
HAPI conformance require separate verification. This documentation change does
not claim that those external checks have passed.
