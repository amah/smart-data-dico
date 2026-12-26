# Data Dictionary Management System - User Guide

This guide provides comprehensive instructions for using the Data Dictionary Management System.

## Table of Contents

1. [Introduction](#introduction)
2. [Getting Started](#getting-started)
3. [Navigation](#navigation)
4. [Working with Services](#working-with-services)
5. [Managing Entities](#managing-entities)
6. [Attributes and Relationships](#attributes-and-relationships)
7. [State Machines](#state-machines)
8. [Version Control](#version-control)
9. [Visualization](#visualization)
10. [Search](#search)
11. [Running Generated SQL](#running-generated-sql)
12. [API Reference](#api-reference)
13. [Troubleshooting](#troubleshooting)

## Introduction

The Data Dictionary Management System is a comprehensive tool for managing data dictionaries across your organization. It provides a centralized repository for defining, documenting, and versioning data entities, attributes, and relationships.

### Key Features

- Centralized repository for data dictionaries
- Version control for tracking changes
- User-friendly interface for creating and editing dictionaries
- Visualization of entity relationships
- Export capabilities for sharing dictionaries
- API for programmatic access

## Getting Started

### Accessing the System

1. Open your web browser and navigate to the application URL
2. Log in with your credentials
3. You will be directed to the home page showing an overview of your data dictionaries

### User Roles

The system supports three user roles:

- **Viewer**: Can view all data dictionaries but cannot make changes
- **Editor**: Can view and edit data dictionaries
- **Admin**: Has full access, including user management and system configuration

## Navigation

### Main Navigation

The menu on the left starts with the two ways to explore a model:

- **Diagrams**: draw packages, entities and their behaviour
- **Tables**: list packages, entities, attributes and cases

Then come **Home**, **Changes** (compare versions, history, save), **Quality**, **Documentation** and
**Settings** (data types, metamodel, stereotypes, styles). The section you are in shows its pages.

**Diagram | Table**, at the top right, shows the same package or entity the other way. You stay in the
one you are in: clicking in a diagram opens details next to the diagram, clicking in a table opens
them next to the table. To leave, use **Show in diagram** or **Open entity page** in the details. The
address of a page includes the package and the entity that is open, so it can be shared.

The **star** beside it adds what the page shows to your favorites: a package, an entity, a table, or a
kind of diagram. A state machine or activity has its own star, next to its name. **Favorites** are in the
menu and on the home page, with **Recent** (the elements you looked at last) below them. They are yours
alone, separate for each project, and not part of the model's files. A favorite follows its element when
that is renamed or moved. One that was deleted is crossed out until you remove it.

Below them are the packages, one level at a time. Click one to see what is in it, use the arrow to
go back, or type in the filter to find a package or an entity.

With keyboard shortcuts on, `G` then `D` or `T` goes to Diagrams or Tables, and `D` switches.

### Breadcrumb Navigation

Breadcrumb navigation at the top of each page helps you understand your current location and navigate back to previous levels.

## Working with Services

Services (or microservices) are the top-level organizational units in the system.

### Viewing Services

1. Click on "Services" in the main navigation
2. The services page displays all available microservices
3. Each service shows the number of entities it contains

### Service Details

Click on a service name to view its details, including:

- Service description
- List of entities
- Recent changes
- Service metadata

## Managing Entities

Entities represent the data structures in your system.

### Viewing Entities

1. Navigate to a service
2. The entities page displays all entities for the selected service
3. Each entity shows its name, description, and attribute count

### Creating a New Entity

1. Navigate to the service where you want to create the entity
2. Click the "New Entity" button
3. Fill in the entity details:
   - Name: A unique identifier for the entity
   - Description: A clear description of what the entity represents
   - Version: The initial version number
4. Add attributes (see [Attributes and Relationships](#attributes-and-relationships))
5. Click "Save" to create the entity

### Editing an Entity

1. Navigate to the entity you want to edit
2. Click the "Edit" button
3. Modify the entity details
4. Click "Save" to update the entity

### Deleting an Entity

1. Navigate to the entity you want to delete
2. Click the "Delete" button
3. Confirm the deletion
4. Note: Deletion is permanent and will remove all versions of the entity

## Attributes and Relationships

### Managing Attributes

Attributes define the properties of an entity.

#### Adding an Attribute

1. In the entity editor, scroll to the Attributes section
2. Click "Add Attribute"
3. Fill in the attribute details:
   - Name: A unique identifier for the attribute
   - Description: What the attribute represents
   - Type: The data type (string, number, boolean, etc.)
   - Required: Whether the attribute is mandatory
   - Format: Additional format information (e.g., email, date)
   - Default Value: The default value, if any
   - Examples: Sample values
4. Click "Add" to add the attribute

#### Editing an Attribute

1. In the entity editor, find the attribute you want to edit
2. Click the "Edit" button next to the attribute
3. Modify the attribute details
4. Click "Save" to update the attribute

#### Deleting an Attribute

1. In the entity editor, find the attribute you want to delete
2. Click the "Delete" button next to the attribute
3. Confirm the deletion

### Managing Relationships

Relationships define how entities are connected to each other.

#### Adding a Relationship

1. In the entity editor, scroll to the Relationships section
2. Click "Add Relationship"
3. Fill in the relationship details:
   - Name: A descriptive name for the relationship
   - Type: The relationship type (hasOne, hasMany, belongsTo, manyToMany)
   - Target Entity: The entity this relationship connects to
   - Inverse Name: The name of the relationship from the target's perspective
   - Required: Whether the relationship is mandatory
4. Click "Add" to add the relationship

#### Editing a Relationship

1. In the entity editor, find the relationship you want to edit
2. Click the "Edit" button next to the relationship
3. Modify the relationship details
4. Click "Save" to update the relationship

#### Deleting a Relationship

1. In the entity editor, find the relationship you want to delete
2. Click the "Delete" button next to the relationship
3. Confirm the deletion

## State Machines

State machines document an entity's lifecycle. Open an entity and select the **State Machines**
tab to view its machines, expand their diagrams, or create and edit them. Each machine defines an
initial state, one or more named states, and zero or more transitions.

- `stateAttribute` optionally identifies the entity attribute that stores the current state.
- Marking a state terminal keeps wildcard transitions from originating there. It is drawn as a UML
  final state, unless a transition leaves it. Explicit outgoing transitions from a terminal state are
  currently allowed.
- A transition's `on` and `guard` values are descriptive strings; the application does not execute
  them. `on` is not a reference to a modeled Event UUID.
- A transition can invoke an ordered list of modeled actions. Those action UUIDs must belong to
  the same package.

Editors and administrators can create and update machines. Only administrators can delete them.
API/UI writes validate entity, attribute, state, transition, and action references. Directly edited
YAML receives only collision checks when loaded, so use the format-reference checklist when
authoring files by hand.

### State machines, activities, sequences and events

**Diagrams** lists **State machines**, **Activities** and **Sequences** of the whole model, or of the
package you are in. Choose one in the list beside the diagram, or filter it by class, package or name.
Above the diagram are links to the class, to what it calls and to what uses it. Each diagram has its
own address, so you can send a link to it.

**Tables** has the same as **State machines** and **Activities**, plus **Events** with who sends and who
receives each. A name opens it on the page of its class; **Activity**, **Sequence** and **State
machine** open the diagram.

### Use cases, components and deployment

**Diagrams** and **Tables** both list these three. They need a project in the UML format: use **Convert to
UML…** in the project menu for an older one.

- **Use cases**: who does what with the system. Actors are linked to use cases, which can include,
  extend or specialize others, and are drawn inside the component they belong to.
- **Components**: the parts of the system. Two are connected when one provides an interface that the
  other needs. An interface is an entity with the kind **Interface**, set in its Definition tab.
- **Deployment**: the machines and servers (nodes), and the artifacts installed on them.

Use the **Add** buttons above the diagram or table. Click an element for its details, where you can also
edit or delete it. Deleting one removes its relations and leaves the others in the model.

## Cases

A **case** shows the part of the model that one business activity needs. It starts from one or more root
entities, such as the root of an aggregate, and takes the parts they are made of (composition, and
attributes whose type is another class). Whatever else they are linked to is listed as well, marked
**Linked**, but is not in the case until you add it.

- **To extend a case**, choose **Add** on the row of a linked entity, or **Add to case** in the header for
  the list of all of them. What the added entity is linked to then appears below it, ready to be added too.
- **To reduce it**, choose **Remove** on the row. A part that is removed stays listed as linked. **Hide**, in
  the **Add to case** list, takes an entity out of sight; the same list shows it again.
- An entity that several others lead to is in the case once. The other rows say **Already in the case** and
  lead to it.
- **Fields** shows the fields of every entity; the number of fields on a row shows those of that entity.
- **Diagram** and **Table** switch between the two views of the same case.
- With the keyboard, the up and down arrows go from row to row, right opens a row and left closes it.

Choose **Edit the case** in the **…** menu to change the root entities, or how many levels of parts come
along by themselves.

## Version Control

The system includes version control to track changes to your data dictionaries.

### Saving

Choose **Changes → Save and publish**, or **Save and publish** in the workspace menu at the top right.
The page shows what changed in the model since the last saved version, as in **Compare versions**, and
the files concerned. **Save** keeps all of it as a new version. Without a description, the version is
named after its changes. **Publish** sends the saved versions to the team, **Get the latest** fetches theirs.

### Comparing versions

**Changes → Compare versions** shows what changed in the model between two versions. It starts with the last saved version and your current files; choose others under **Before** and **After**.

- **List** follows the model: package, then its classes and associations, then their attributes, ends, operations, states and transitions. Under each is the property that changed, with its value before and after. Every kind of element is compared, also cases, rules, events, profiles and what stereotypes say.
- **Diagram** draws the classes and associations that changed in one class diagram: `+` added, `−` removed, `~` changed. Click one to see its changes.
- **May break** marks what can need work elsewhere, and says why: a value that is now required, a name that code uses, a type that no longer fits.
- Filter by name, package, kind of element, or what happened to it. The filters are kept in the address, so you can send a link to what you see.

With many changes, the list starts with the packages and how much changed in each. Arrow keys move through it as in a file tree. If a version can't be read, the page says why.

**History**, also under **Changes**, lists the saved versions. **What changed** compares a version with
the one before it, **Compare with now** with the current files.

### Undoing a version

In **History**, click **Undo…** next to a version. You first see what would change. **Undo version**
then takes back that one version and saves the result as a new one. Later versions stay.

### Merging a workspace

Choose **Merge** in the workspace menu, then the workspace to bring into the current one. You see its
changes before you confirm. A merge is done completely or not at all: with unsaved changes, with the
same lines changed on both sides, or when the resulting model would be broken, it is refused with the
reason and your files stay as they are.

## Visualization

The visualization feature helps you understand the relationships between entities.

### Viewing Entity Relationships

1. Click on **Diagrams**. You see the packages, with an arrow to each package they need. Click one to
   see what it needs and why, double-click it to open it. With many arrows, only those of the package
   you click are drawn. **Classes** shows all packages at once
2. Click an entity for its details, or double-click it to see only what it is connected to
3. Use the controls to zoom in/out and pan the diagram

### UML Diagrams of Behaviour

Choose the kind of diagram in the list above it, or in the menu, and then the behaviour to show. The links next to it lead to the activities it uses and to what uses it.

- **State machines**: the states of an entity and the transitions between them, written as
  `trigger [guard] / actions`. Transitions from any state leave the frame around these states.
- **Activities**: the steps of an action. Signals sent and awaited have UML's own symbols. Click a
  called action to open its activity.
- **Sequences**: who takes part when an action is called, and the messages between them. It is
  worked out from the steps of the actions, so there is nothing more to model. An external system
  has a dashed box, and a signal ends in a dot when nothing in the model waits for it.

  **By participant** shows the same messages as a communication diagram: who talks to whom, numbered
  in order, `1.2` being part of `1`.

All three are edited in the State Machines and Actions tabs of the entity.

### Customizing the Visualization

1. Click on "Options" above the diagram
2. Adjust the display options:
   - Layout: How entities are arranged (hierarchical, force-directed, etc.)
   - Show Attributes: Whether to display entity attributes
   - Show Relationship Labels: Whether to display relationship names
   - Group by Microservice: Whether to group entities by service
3. Click "Apply" to update the visualization

### Exporting the Visualization

1. Click on "Options" above the diagram
2. Select the export format (PNG, SVG, or PDF)
3. Click "Export" to download the visualization

## Quality

**Quality** scores each package: how much of it is described, correct and linked. It covers classes, and
in the UML format also actors, use cases, components, artifacts and nodes. Open a package to see the
score of each element, or click the number under **To improve** for the list of what to do. The list has
errors (a type that doesn't exist, a link that leads nowhere), warnings (a stereotype that misses a
value) and advice (no description, a use case without an actor, a state no transition leads to).

## Search

The search feature helps you find entities, attributes, and relationships.

### Basic Search

1. Enter a search term in the search box in the top navigation
2. Press Enter or click the search icon
3. The search results page displays matching entities, attributes, and relationships

### Advanced Search

1. Click on "Advanced" next to the search box
2. Specify search criteria:
   - Search in: Where to search (entities, attributes, relationships)
   - Service: Limit search to a specific service
   - Type: Limit search to a specific type (string, number, etc.)
   - Required: Limit search to required/optional fields
3. Click "Search" to execute the advanced search

## Hiding and styling model elements

Two non-destructive view features keep large models readable — nothing is deleted, and both are reversible.

### Hide clutter (backup/temp tables from reverse-engineering)
- **Hide one element**: use the Hide action in the entity list; it drops out of lists, diagrams, search, and exports. Toggle **Show hidden** to see and un-hide them.
- **Hide in bulk** with rules: add patterns (e.g. `*_bak`, `tmp_*`) so matching tables are hidden everywhere at once — useful right after a reverse-engineering run. An explicit Un-hide always wins over a rule. See `hide-model-data.md`.

### Style elements by role
- Classes are drawn as in UML. Their boxes show only the name, so that the relations stand out: click one for its attributes and other details. **Attributes** above the diagram (on a phone, in **Options**) shows attributes and operations in the boxes. The choice is remembered, but diagrams with more than 60 classes start with them hidden.
- A style can use another UML symbol, or a shape of your own from **Element Styles** or a UML profile.
- Open **Element Styles** (`/element-styles`) to define named styles (colors, border, shape, icon, badge, emphasis) and rules that bind them to a **stereotype**, a detected **role** (aggregate root, relation/junction table, reference/lookup, remote reference), or a name pattern.
- Styled elements stand out in the diagrams (e.g. aggregate roots emphasized) and carry a colored badge in the entity list. The AI assistant can also define styles and apply them on request. See `element-style.md`.

## Running Generated SQL

When the AI assistant produces a SQL query, the fenced ```sql block in the chat
shows a **▶ Run** button so you can execute it against the package's real database
without leaving the app.

### Running a query

1. Click **▶ Run** on a ```sql code block.
2. The first time for a package, a **Connect** form opens, pre-filled from the
   package's physical configuration (dialect, host, database). Enter the database
   **user** and **password** and click **Connect & run**. For **SQLite**, choose the
   `sqlite` dialect and give the database **file** path — no user or password is needed.
   (For Postgres/MySQL/SQL Server/Oracle the matching driver must be installed — see the
   README's driver table; SQLite works out of the box.)
3. Results appear in a grid. Scroll down to load more rows — they are fetched in
   chunks on demand, so large result sets don't have to load all at once.
4. Use **Copy CSV** to copy the visible results to the clipboard.

> The connection is **read-only**: only a single `SELECT` query runs. Statements
> that would modify data are rejected before reaching the database.

### Credentials

Your database credentials are kept **in memory for your session only**, scoped to
the package, and expire after about 30 minutes of inactivity. They are never saved
to disk, never logged, and the password is never returned in any response. Use the
account's read-only role.

### Errors go back to the assistant

If the query fails (for example, a wrong column name), the failed SQL and the
database error are posted back into the chat. The assistant explains what went
wrong and replies with a corrected query — which carries its own **▶ Run** button,
so you can run the fix in one click. Repeat as needed; each failure is handed back
to the assistant conversationally.

## API Reference

The system provides a RESTful API for programmatic access to data dictionaries.

### Authentication

All API requests require authentication using a JWT token.

To obtain a token:

```
POST /api/auth/login
{
  "username": "your-username",
  "password": "your-password"
}
```

Include the token in subsequent requests:

```
Authorization: Bearer your-token
```

### API Endpoints

#### Services

- `GET /api/services`: Get all services
- `GET /api/services/:service`: Get service details
- `GET /api/services/:service/entities`: Get all entities for a service

#### Entities

- `GET /api/services/:service/entities/:entity`: Get entity details
- `POST /api/services/:service/entities`: Create a new entity
- `PUT /api/services/:service/entities/:entity`: Update an entity
- `DELETE /api/services/:service/entities/:entity`: Delete an entity

#### State Machines

- `GET /api/entities/:uuid/state-machines`: List an entity's state machines
- `GET /api/state-machines/:uuid`: Get a state machine
- `POST /api/state-machines`: Create a state machine (editor or administrator)
- `PUT /api/state-machines/:uuid`: Update a state machine (editor or administrator)
- `DELETE /api/state-machines/:uuid`: Delete a state machine (administrator only)

#### Version Control

- `POST /api/save`: Save all changes as a new version
- `POST /api/diff/logical`: Compare two versions
- `POST /api/merge/preview`, `POST /api/merge`: Merge a workspace into the current one
- `POST /api/revert/preview`, `POST /api/revert`: Undo one saved version

#### Search

- `GET /api/search?q=query`: Search for entities, attributes, and relationships

For detailed API documentation, refer to the Swagger documentation at `/api-docs`.

## Troubleshooting

### Common Issues

#### Login Issues

- Ensure you are using the correct username and password
- Check if your account is active
- Clear browser cookies and try again

#### Entity Not Saving

- Check if all required fields are filled
- Ensure you have the necessary permissions
- Check for validation errors in the form

#### Visualization Not Loading

- Check your browser console for errors
- Try refreshing the page
- Ensure your browser supports SVG and Canvas

### Getting Help

If you encounter issues not covered in this guide:

1. Check the FAQ section in the application
2. Contact your system administrator
3. Submit a support ticket through the "Help" menu
