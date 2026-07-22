# StatusHub Data Model

## Service
Represents a monitored service/component shown on the status page.

| Field | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| name | string(100) | Display name |
| slug | string(60) | URL-safe identifier, unique |
| description | string(500) | Short description |
| group_name | string(80)? | Optional grouping label |
| status | enum(ServiceStatus) | Current operational status |
| sort_order | integer | Display ordering within group |
| show_on_page | boolean | Visibility on public page |
| created_at | timestamp | Creation time (UTC) |
| updated_at | timestamp | Last modification time (UTC) |

**ServiceStatus enum:** `operational` | `degraded` | `partial_outage` | `major_outage` | `maintenance`

## Incident
Represents a disruption or maintenance event affecting one or more services.

| Field | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| title | string(200) | Incident headline |
| incident_type | enum(IncidentType) | Incident classification |
| severity | enum(Severity)? | Impact severity level |
| status | enum(IncidentStatus) | Current lifecycle state |
| started_at | timestamp | When incident began (UTC) |
| resolved_at | timestamp? | When resolved (UTC) |
| created_at | timestamp | Record creation (UTC) |
| updated_at | timestamp | Last modification (UTC) |

**IncidentType enum:** `incident` | `maintenance`
**Severity enum:** `minor` | `major` | `critical`
**IncidentStatus enum:** `investigating` | `identified` | `monitoring` | `resolved` | `scheduled` | `in_progress` | `completed`

## IncidentService (join)
Links incidents to affected services (many-to-many).

| Field | Type | Description |
|---|---|---|
| incident_id | UUID | FK → Incident |
| service_id | UUID | FK → Service |

Composite PK: (incident_id, service_id)

## IncidentUpdate
A timestamped update entry within an incident timeline.

| Field | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| incident_id | UUID | FK → Incident |
| status | enum(IncidentStatus) | Status at time of update |
| body | string(2000) | Update message (markdown) |
| author | string(100) | Name of person/system posting |
| created_at | timestamp | Update time (UTC) |

## Subscriber
Email subscriber for incident notifications.

| Field | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| email | string(254) | Subscriber email, unique |
| confirmed | boolean | Email confirmation state |
| confirmation_token | string(64) | Token for opt-in verification |
| created_at | timestamp | Subscription time (UTC) |

## Relationships
- Service 1:N IncidentUpdate (indirect via IncidentService)
- Incident 1:N IncidentUpdate
- Incident M:N Service (via IncidentService)