# Faculty Workload Management System (FWMS)

Mini project prototype for Software Engineering (ESC591), Aditya Raj Naskar (16500124044).

It helps a college department share the teaching of a semester fairly. The HOD gives every subject of every section
(and every lab batch) to a faculty member while seeing each member's hours against the AICTE weekly limit
(Professor 14, Associate Professor 16, Assistant Professor 18). The academic office approves the sheet, the timetable
is made with clash checks, and leave is covered by free colleagues.

## Running it

Needs Node.js 22.13 or newer. Nothing else: the database is SQLite through Node's own `node:sqlite` module.

```
npm install
npm run dev
```

Open http://127.0.0.1:5104 . The database `data/fwms.db` is created with the sample data the first time.

Other commands:

```
npm run build     # build the React pages into dist/
npm start         # serve the built pages and the API on the same port
npm run seed      # wipe the database and load the sample data again
npm test          # unit and API tests on a throwaway copy of the data
```

The sample leave dates are worked out from the day you run `npm run seed`, so run it shortly before a demo.

## Demo logins

```
Academic office   admin@fwms.test      admin123
HOD               hod@fwms.test        hod123
Faculty           debashis@fwms.test   faculty123
```

Every other faculty member signs in with their first name, for example `rohit@fwms.test`, password `faculty123`.
All names in the sample data are made up.

## What a demo can show

1. HOD: the home page says 6 hours still need a teacher. On **Allocation**, CSE-7B has two open subjects.
   Give Cloud Computing to Dr. Sanjay Mondal. Try the ML Lab B2 batch with Dr. Mousumi Banerjee: the bar turns red
   because she would go over 14 hours, and it is refused unless an overload reason is given.
2. **Timetable**: pick a class under *Still to place* and the free periods turn green, the clashing ones grey.
   *Arrange the rest* places all open hours without clashes.
3. **Allocation**: the HOD presses *Submit for approval*; under **Approval** the academic office approves it or sends
   it back with a note; each member then acknowledges it under *My subjects*.
4. **Leave**: Mr. Debashis Roy has a pending request. Approving it lists his classes that day with free colleagues
   for each period; assigning one sends that colleague an alert.

The prototype was kept small on purpose. Sections, rooms and user accounts come with the sample data, and the
SRS functions for other duties and CSV reports are not built.

## Deploying on Render

The repository has a `render.yaml` Blueprint. In the Render dashboard choose **New > Blueprint**, pick this
repository and accept the settings. Or make a **Web Service** by hand with:

```
Build command   npm ci --include=dev && npm run build
Start command   npm start
Environment     NODE_VERSION=22, NODE_ENV=production, FWMS_SECRET=<any long random text>
```

The free plan has no lasting disk, so the database starts again with the sample data after each restart.

## Layout

```
server/          Express 5 API (index.js starts it, app.js builds it)
  db.js          schema, scrypt passwords, query helpers, tx()
  lib.js         load limits, requirements, clash check, auto-arrange, free-faculty lookup
  sample.js      sample department data
  routes/        auth, masters, workload, timetable, leave, reports (alerts and the home page figures)
src/             React front end (Vite)
  components/    page shell (top bar with the menu), toast, confirm box, side panel, load bar
  pages/         one file per screen
tests/           node:test unit and API tests
```
