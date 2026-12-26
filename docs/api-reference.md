# Data Dictionary Management System - API Reference

This document provides detailed information about the RESTful API endpoints available in the Data Dictionary Management System.

## Base URL

All API endpoints are relative to the base URL:

```
https://your-domain.com/api
```

## Authentication

Most API endpoints require authentication. The API uses JWT (JSON Web Token) for authentication.

### Obtaining a Token

```http
POST /auth/login
Content-Type: application/json

{
  "username": "your-username",
  "password": "your-password"
}
```

**Response**:

```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": "user-id",
    "username": "your-username",
    "role": "admin"
  }
}
```

### Using the Token

Include the token in the Authorization header for all authenticated requests:

```http
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

## Error Handling

The API uses standard HTTP status codes to indicate the success or failure of a request.

Common status codes:

- `200 OK`: The request was successful
- `201 Created`: A resource was successfully created
- `400 Bad Request`: The request was invalid
- `401 Unauthorized`: Authentication is required or failed
- `403 Forbidden`: The authenticated user doesn't have permission
- `404 Not Found`: The requested resource was not found
- `500 Internal Server Error`: An error occurred on the server

Error responses include a JSON body with details:

```json
{
  "message": "Error message",
  "error": "Detailed error information (only in development mode)"
}
```

## API Endpoints

### Services

#### Get All Services

Retrieves a list of all services (microservices).

```http
GET /services
```

**Response**:

```json
[
  {
    "id": "user-service",
    "name": "User Service",
    "entityCount": 2
  },
  {
    "id": "product-service",
    "name": "Product Service",
    "entityCount": 1
  }
]
```

#### Get Service Entities

Retrieves all entities for a specific service.

```http
GET /services/{service}/entities
```

**Parameters**:
- `service`: The service ID

**Response**:

```json
[
  {
    "id": "User",
    "name": "User",
    "description": "User entity"
  },
  {
    "id": "Profile",
    "name": "Profile",
    "description": "User profile entity"
  }
]
```

### Entities

#### Get Entity Schema

Retrieves the schema for a specific entity.

```http
GET /services/{service}/entities/{entity}
```

**Parameters**:
- `service`: The service ID
- `entity`: The entity ID

**Response**:

```json
{
  "id": "User",
  "name": "User",
  "description": "User entity",
  "microservice": "user-service",
  "version": "1.0.0",
  "attributes": [
    {
      "name": "id",
      "description": "User ID",
      "type": "string",
      "required": true
    },
    {
      "name": "email",
      "description": "User email",
      "type": "string",
      "format": "email",
      "required": true
    }
  ],
  "relationships": [
    {
      "name": "profile",
      "description": "User profile",
      "type": "hasOne",
      "target": "Profile",
      "required": false
    }
  ]
}
```

#### Create Entity

Creates a new entity.

```http
POST /services/{service}/entities
Content-Type: application/json
Authorization: Bearer your-token

{
  "id": "NewEntity",
  "name": "New Entity",
  "description": "A new entity",
  "microservice": "service-name",
  "version": "1.0.0",
  "attributes": [
    {
      "name": "id",
      "description": "Entity ID",
      "type": "string",
      "required": true
    }
  ]
}
```

**Parameters**:
- `service`: The service ID

**Response**:

```json
{
  "message": "Entity created successfully",
  "entity": {
    "id": "NewEntity",
    "name": "New Entity",
    "description": "A new entity",
    "microservice": "service-name",
    "version": "1.0.0"
  }
}
```

#### Update Entity

Updates an existing entity.

```http
PUT /services/{service}/entities/{entity}
Content-Type: application/json
Authorization: Bearer your-token

{
  "id": "ExistingEntity",
  "name": "Updated Entity",
  "description": "An updated entity",
  "microservice": "service-name",
  "version": "1.0.1",
  "attributes": [
    {
      "name": "id",
      "description": "Entity ID",
      "type": "string",
      "required": true
    },
    {
      "name": "name",
      "description": "Entity name",
      "type": "string",
      "required": true
    }
  ]
}
```

**Parameters**:
- `service`: The service ID
- `entity`: The entity ID

**Response**:

```json
{
  "message": "Entity updated successfully",
  "entity": {
    "id": "ExistingEntity",
    "name": "Updated Entity",
    "description": "An updated entity",
    "microservice": "service-name",
    "version": "1.0.1"
  }
}
```

#### Delete Entity

Deletes an entity.

```http
DELETE /services/{service}/entities/{entity}
Authorization: Bearer your-token
```

**Parameters**:
- `service`: The service ID
- `entity`: The entity ID

**Response**:

```json
{
  "message": "Entity deleted successfully"
}
```

### Search

#### Search Entities

Searches for entities, attributes, and relationships.

```http
GET /search?q={query}
```

**Parameters**:
- `q`: The search query

**Optional Parameters**:
- `service`: Filter by service
- `type`: Filter by type (entity, attribute, relationship)

**Response**:

```json
[
  {
    "type": "entity",
    "entityName": "User",
    "microservice": "user-service",
    "name": "User",
    "description": "User entity",
    "path": "/services/user-service/entities/User",
    "matchContext": "User entity for authentication"
  },
  {
    "type": "attribute",
    "entityName": "User",
    "microservice": "user-service",
    "name": "email",
    "description": "User email address",
    "path": "/services/user-service/entities/User",
    "matchContext": "email: User email address"
  }
]
```

### Version Control

#### Get the history

```http
GET /git/dictionaries/log/.?maxCount=20
```

```json
{
  "commits": [
    { "hash": "abc123…", "hashAbbrev": "abc123", "author": "John Doe", "date": "2026-01-01T12:00:00Z", "message": "Add suppliers" }
  ],
  "total": 1
}
```

#### List behaviors

The state machines, activities (operations with steps) and events of the model, with the package and
class each belongs to, and the ids of what they call, send and receive.

```http
GET /uml/behaviors
```

#### Favorites and recent items

The user's own, in the open project. Every call answers with both lists, using the names of today; a
favorite that isn't in the model has `missing: true`. For any role.

```http
GET /bookmarks
POST /bookmarks/favorites
DELETE /bookmarks/favorites?key=<key>
POST /bookmarks/recent
```

The body says what it is: `{ "kind": "package", "package": "orders" }`,
`{ "kind": "class", "package": "orders", "name": "Order" }`, `{ "kind": "state-machine", "id": "…" }` (or
`activity`), or `{ "kind": "page", "address": "/flat/events", "name": "Events" }`.

#### Preview a save

What saving would put in the new version. Changes nothing. Compare `head` with the current files to see
the changes of the model: `GET /uml/changes?before=<head>&after=`. Editor or administrator.

```http
GET /save/preview
```

```json
{ "data": { "head": "abc123…", "files": [{ "path": "product-service/Supplier.uml.yaml", "status": "added" }] } }
```

`status` is `added`, `removed` or `changed`.

#### Save

Saves all changed, new and deleted files of the project as a new version. Answers 409 when there is
nothing to save. Editor or administrator.

```http
POST /save

{ "message": "Add suppliers" }
```

```json
{ "data": { "commit": "ghi789…", "files": ["product-service/Supplier.uml.yaml"] } }
```

#### Compare two versions

```http
POST /diff/logical

{
  "left": { "type": "git-ref", "ref": "HEAD" },
  "right": { "type": "all-services" }
}
```

A side is `{ "type": "git-ref", "ref" }` (a branch, tag, commit or tree, optionally with `service` for
one package), `{ "type": "all-services" }` or `{ "type": "service", "name" }` for the current files.
A version that can't be read answers 422 with the reason, never an empty result. State machines,
actions, cases and events are not compared here; use the tree of changes for those.

The tree of changes compares every kind of element, and sends only what changed. `before` and `after`
are refs; an empty one is the current files. Each node has a `status` (`unchanged` when only something
inside it changed), `properties` with `before` and `after`, and `children`:

```http
GET /uml/changes?before=HEAD&after=
```

#### Merge a workspace, or undo a version

Both have a preview that changes nothing:

```http
POST /merge/preview    { "source": "workspace/draft" }
POST /revert/preview   { "commitHash": "abc123" }
```

```json
{
  "data": {
    "head": "…", "result": "…",
    "files": ["product-service/Supplier.uml.yaml"], "filesOutside": [],
    "conflicts": [], "unsaved": [], "empty": false
  }
}
```

`head` and `result` can be compared as git refs. `problem` is there when the resulting model couldn't
be used. Send both back to apply exactly what was previewed:

```http
POST /merge    { "source": "workspace/draft", "head": "…", "result": "…" }
POST /revert   { "commitHash": "abc123", "head": "…", "result": "…" }
```

They answer 409, with the project unchanged, for unsaved changes, conflicts, a model that would be
broken, or a project that changed since the preview. Merging needs an editor or administrator, undoing
an administrator. `/revert` undoes that one version with a new one; later versions stay.

### State Machines

State machines are entity-owned, modeling-only lifecycle definitions. The application stores them
in package YAML under `stateMachines:`; it does not execute transitions or evaluate guards.

#### State-machine shape

```json
{
  "uuid": "sm-order-fulfillment",
  "name": "fulfillment",
  "description": "Tracks fulfillment",
  "ownerRef": "96a3ac78-d30b-4bf5-bb61-bf3174212f6c",
  "stateAttribute": "status",
  "initialState": "PENDING",
  "states": [
    { "name": "PENDING" },
    { "name": "DELIVERED", "terminal": true }
  ],
  "transitions": [
    {
      "uuid": "tr-deliver",
      "from": "PENDING",
      "to": "DELIVERED",
      "on": "delivery.confirmed",
      "guard": "addressVerified",
      "invoke": ["act-order-notifyDelivered"]
    }
  ],
  "createdAt": "2026-01-01T00:00:00.000Z",
  "updatedAt": "2026-01-01T00:00:00.000Z"
}
```

`ownerRef` is an entity UUID and `stateAttribute`, when supplied, is an attribute name on that
entity. Each state requires a name. Each transition requires `uuid`, `from`, `to`, and `on`;
transition UUIDs are unique within the machine. `from` accepts a state name or `"*"`, while `to`
must name a state. `on` and `guard` are opaque strings, not Event references. `invoke` is an
ordered list of action UUIDs from the same package.

`terminal` is currently a presentation marker rather than a validation rule. The state-machine
diagram excludes terminal states when displaying a wildcard transition, but explicitly authored
outgoing transitions from a terminal state are accepted.

#### List machines for an entity

```http
GET /entities/{entityUuid}/state-machines
```

Returns `{ "message": "Success", "data": [<state-machine>, ...] }`.

#### Get one machine

```http
GET /state-machines/{uuid}
```

Returns `{ "message": "Success", "data": <state-machine> }`, or `404` when it does not exist.

#### Create a machine

```http
POST /state-machines
Authorization: Bearer your-token
Content-Type: application/json

{
  "name": "fulfillment",
  "ownerRef": "96a3ac78-d30b-4bf5-bb61-bf3174212f6c",
  "stateAttribute": "status",
  "initialState": "PENDING",
  "states": [{ "name": "PENDING" }, { "name": "DONE", "terminal": true }],
  "transitions": []
}
```

The machine UUID is generated when omitted; `transitions` defaults to an empty array. Requires the
editor or administrator role. Returns `201` with the created machine, or `400` with field-level
`errors` when validation fails.

#### Update a machine

```http
PUT /state-machines/{uuid}
Authorization: Bearer your-token
Content-Type: application/json

{ "description": "Updated description" }
```

Updates the supplied fields and preserves the UUID from the URL. Requires the editor or
administrator role. Returns `404` when absent and `400` for validation errors.

#### Delete a machine

```http
DELETE /state-machines/{uuid}
Authorization: Bearer your-token
```

Requires the administrator role. Returns `404` when absent.

The validation above applies to API writes. Direct YAML loading only detects duplicate machine
UUIDs and duplicate `(ownerRef, name)` pairs; it does not perform the same reference and structural
validation, and ignores entries missing `uuid`, `name`, or `ownerRef`.

### UML Model

The model as UML, for display. The same for a project in either file format. Names
that refer to other elements come resolved: `{ "name", "id", "metaclass", "package" }`.

```http
GET /uml/diagram?package={path}&classifier={name}
```

What a diagram draws: `data.packages`, `data.classifiers` and `data.associations`.
Without parameters it is the whole model. With both, it is that classifier and its
neighbours, whichever package they are in. Hidden elements are left out. A classifier
carries its operations (`ownedOperations`, their steps in `method`) and state machines
(`ownedBehaviors`), with the operations and signals these name resolved too.

```http
GET /uml/packages
```

Returns every package with the names of its entities and cases, and which packages need which others
(`dependencies`: `from`, `to`, `count`, and up to 50 `uses`).

```http
GET /uml/classifier?package={path}&name={name}
```

One classifier: `data.classifier`, its `data.associations` from every package, and
what refers to it (`data.specializations`, `data.usedBy`).

Both answer `404` when the package or classifier doesn't exist.

```http
GET /uml/system
POST /uml/system
DELETE /uml/system/{id}
```

What is around the classes: `data.elements` (actors, use cases, components, artifacts and nodes) and
`data.links` between them, with the `interfaces` and `classes` they can refer to. `canHold` is false for
a project in the earlier format, which can only be read.

`POST` adds an element, or replaces the one with the `id` given, and answers with its `id`. It refers to
others by id, and `linked` lists those it is linked to:

```json
{ "metaclass": "UseCase", "package": "orders", "name": "Place an order", "includes": ["<id>"], "linked": ["<id of an actor>"] }
```

A change the model can't hold is refused with the reason in `message`, and nothing is written. `DELETE`
also removes what refers to the element. Both are for editors and administrators.

### Graph Data

#### Get Graph Data

Retrieves graph data for visualization.

```http
GET /graph/{service}
```

**Parameters**:
- `service`: The service ID

**Response**:

```json
{
  "nodes": [
    {
      "id": "User",
      "label": "User",
      "type": "entity",
      "microservice": "user-service"
    },
    {
      "id": "Profile",
      "label": "Profile",
      "type": "entity",
      "microservice": "user-service"
    }
  ],
  "edges": [
    {
      "id": "User-Profile",
      "source": "User",
      "target": "Profile",
      "label": "hasOne",
      "type": "hasOne"
    }
  ]
}
```

### SQL Execution

Runs AI-generated SQL against a package's **physical database**, read-only. Used by
the **▶ Run** button on ```sql blocks in the AI chat panel.

**Dialects & drivers**
- Supported `dialect` values: `postgres`, `mysql`, `mssql`, `oracle`, `sqlite`.
- The `pg` / `mysql2` / `mssql` / `oracledb` drivers are **optional peer dependencies** —
  install only the one you need (`npm install pg`, etc.). Querying a dialect whose
  driver is absent returns an error naming the package to install.
- **SQLite** needs no driver (Node's built-in `node:sqlite`); its `connection` is
  `{ "file": "/path/to/db.sqlite" }` and it takes no `user`/`password`.

**Safety & credentials**
- Only a single read-only `SELECT` / `WITH` statement is accepted; anything else is
  rejected before the database is touched.
- Database credentials are cached **in memory only, per package, with a sliding
  ~30-minute TTL**. They are never written to disk, never logged, and the password is
  **redacted from every response**.
- Results stream from a server-side cursor: the query is opened once and rows are
  fetched in chunks on demand (it is not re-run per page).

#### Connect

Caches read-only credentials for a package. Requires `ADMIN` or `EDITOR`.

```http
POST /api/sql/connect
```

**Body**:

```json
{
  "packageName": "order-service",
  "dialect": "postgres",
  "connection": { "host": "db", "port": "5432", "database": "orders" },
  "user": "readonly",
  "password": "••••••"
}
```

**Response** — the redacted connection (never includes the password):

```json
{ "data": { "dialect": "postgres", "connection": { "host": "db", "database": "orders" }, "user": "readonly" } }
```

`502` if the connection probe fails.

#### Get / Drop Connection

```http
GET    /api/sql/connection/{packageName}   // redacted connection, or { "data": null }
DELETE /api/sql/connection/{packageName}   // drop the cached connection
```

#### Run

Runs a query and returns the first chunk. Requires `ADMIN`, `EDITOR`, or `VIEWER`.

```http
POST /api/sql/run
```

**Body**: `{ "packageName": "order-service", "sql": "SELECT ...", "chunk": 100 }`

**Response**:

```json
{ "data": { "resultId": "r-ab12", "columns": ["id", "total"], "rows": [[1, 42.0]], "done": false } }
```

`resultId` is `null` when all rows fit in the first chunk. Status codes:
- `400` — failed the read-only/single-statement guard
- `409` — no cached connection for the package (`code: "no-connection"`)
- `422` — database error, body `{ "error": "<db message>" }`. The AI chat client surfaces this (with the failed SQL) into the conversation so the assistant can explain it and propose a corrected query.

#### Fetch / Close

```http
POST /api/sql/fetch   // { "resultId": "r-ab12", "chunk": 100 } → { data: { rows, done } }; 410 if the cursor expired
POST /api/sql/close   // { "resultId": "r-ab12" } → closes the cursor
```

## Rate Limiting

The API implements rate limiting to prevent abuse. The current limits are:

- 100 requests per minute for authenticated users
- 20 requests per minute for unauthenticated users

When a rate limit is exceeded, the API returns a `429 Too Many Requests` status code.

## Pagination

Endpoints that return lists of items support pagination using the following query parameters:

- `limit`: Maximum number of items to return (default: 20, max: 100)
- `offset`: Number of items to skip (default: 0)

Example:

```http
GET /services?limit=10&offset=20
```

The response includes pagination metadata:

```json
{
  "data": [...],
  "pagination": {
    "total": 45,
    "limit": 10,
    "offset": 20,
    "next": "/services?limit=10&offset=30",
    "prev": "/services?limit=10&offset=10"
  }
}
```

## Filtering

Some endpoints support filtering using query parameters. The specific filters available depend on the endpoint.

Example:

```http
GET /services/{service}/entities?type=string&required=true
```

## Sorting

Some endpoints support sorting using the `sort` query parameter. The value should be the field to sort by, with an optional `-` prefix for descending order.

Example:

```http
GET /services/{service}/entities?sort=-name
```

## Versioning

The API is versioned using URL path versioning. The current version is v1.

```
https://your-domain.com/api/v1/services
```

If no version is specified, the latest version is used.
