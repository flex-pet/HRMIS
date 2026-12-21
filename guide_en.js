/* English user guide. Keep in sync with guide.js: same article ids and block structure. */
window.FLEX_GUIDE_EN={
 "version": "Flex-HRMIS_221226c",
 "ui": {},
 "guides": {
  "hr": {
   "title": "HR app guide",
   "intro": "A walkthrough of the Human Resources app screens: what each screen is, how to work with it, and what to watch out for."
  },
  "portal": {
   "title": "Employee portal guide",
   "intro": "A walkthrough of the employee portal: for the regular employee, for managers and for HR."
  }
 },
 "news": {
  "Flex-HRMIS_221226c": {
   "title": "Old lock system cleanup",
   "items": [
    "Removed the code of the old lock system (tab and group passwords stored in the browser) because it was switched off; sign-in and permissions work with accounts, temporary codes and permission levels.",
    "Blocking edits on screens whose permission is \"Read\" still works as before."
   ]
  },
  "Flex-HRMIS_221226b": {
   "title": "English user guide",
   "items": [
    "The user guide now also comes in English: the guide, search and \"What's new\" show in the language you chose for the interface (Arabic or English).",
    "Search works in both languages."
   ]
  },
  "Flex-HRMIS_221226a": {
   "title": "User guide",
   "items": [
    "Added an in-app user guide (the \"User guide\" button in the Reports menu) for the HR app and the employee portal.",
    "Detailed search across the whole guide by words (ignoring diacritics and hamza forms in Arabic), with highlighted results and a guide filter.",
    "A new permission called \"User guide\": the super admin sees it automatically, and anyone else is granted it from the Users & permissions screen.",
    "A \"What's new\" section recording every change with its version and date, and a version number for the guide itself."
   ]
  },
  "Flex-HRMIS_211226o": {
   "title": "Cards became filters",
   "items": [
    "Number cards now filter the tables below them by status (complete/incomplete, approved, open, overdue…) in Performance Center, Workforce sync, Employee directory, lifecycle, clearance, job descriptions, leave balances, My tasks, mobile clock-in, requests, portal reports, disciplinary actions, assets, pre-close payroll review, payroll exceptions and corrective actions.",
    "The \"Under 3 months\" card in the sync now lists the employees."
   ]
  },
  "Flex-HRMIS_211226n": {
   "title": "Performance system review",
   "items": [
    "KPI pull fix: proposals not yet converted to a KPI are ignored, and a KRA number is set for new rows.",
    "Prevented duplicate notifications to the admin when a manager enters readings."
   ]
  },
  "Flex-HRMIS_211226m": {
   "title": "Pulling readings",
   "items": [
    "The \"Pull monthly readings\" button in Performance Center writes readings into Monthly Actuals.",
    "The employee sees \"Achieved\" in the portal."
   ]
  },
  "Flex-HRMIS_211226l": {
   "title": "Backend limits and manager chain",
   "items": [
    "The backend enforces a limit of 7 active KPIs per position and a total weight of no more than 100.",
    "A manager enters readings for every level of his team, and a delegate with the All permission enters on his behalf."
   ]
  },
  "Flex-HRMIS_211226k": {
   "title": "HR readings lock",
   "items": [
    "A reading entered by HR is locked for the manager, and HR gets a notification when a manager enters readings."
   ]
  },
  "Flex-HRMIS_211226j": {
   "title": "Manager KPI readings",
   "items": [
    "The \"Team KPI readings\" tab in the portal lets the manager enter his team's KPI readings."
   ]
  },
  "Flex-HRMIS_211226i": {
   "title": "Linking performance to the file",
   "items": [
    "The Excel file is now the single source for the final score and appraisal; the performance scores module was removed from HRMIS.",
    "A \"last update\" date for performance data in the portal, and export of approved KPIs to the KPI Library sheet."
   ]
  }
 },
 "sections": {
  "start": {
   "title": "Getting started",
   "desc": "Everything you need before you start: sign-in, navigation, search, permissions and the cards that filter."
  },
  "dashboards": {
   "title": "Dashboards",
   "desc": "A quick view of the company: HR, performance and payroll figures."
  },
  "org": {
   "title": "Structure & headcount",
   "desc": "Company and plants, organization structure and workforce planning."
  },
  "people": {
   "title": "Employee records",
   "desc": "Employee directory and file, orientation, contracts, clearance, lifecycle and reviews."
  },
  "recruit": {
   "title": "Recruitment (Talent Acquisition)",
   "desc": "Manpower requests, vacancies and candidates."
  },
  "timepay": {
   "title": "Time & leave",
   "desc": "Attendance, shifts, leave and reconciliation."
  },
  "payroll": {
   "title": "Payroll",
   "desc": "Payroll calculation, payslips, close review, exceptions and CAPA."
  },
  "development": {
   "title": "Performance & development",
   "desc": "Performance Center (appraisal cycle), appraisals and training."
  },
  "hrtools": {
   "title": "Reports & alerts",
   "desc": "Alerts and deadlines, My tasks, and workforce reports."
  },
  "portalAdmin": {
   "title": "Managing the employee portal from the program",
   "desc": "The screens HR uses to manage the portal: approvals, reports, settings, job descriptions and KPIs."
  },
  "system": {
   "title": "System & data",
   "desc": "Master data, lists, reconciliation, audit, settings and users."
  },
  "p-start": {
   "title": "Getting started",
   "desc": "Signing in to the portal, navigating, and the home page."
  },
  "p-me": {
   "title": "My profile and requests",
   "desc": "Your data, your requests, your payslip and your documents."
  },
  "p-mgr": {
   "title": "For managers",
   "desc": "Your team: approvals, requests, KPIs and delegation."
  },
  "p-hr": {
   "title": "For HR and the admin",
   "desc": "Approval and permission tabs inside the portal."
  }
 },
 "arts": {
  "login": {
   "title": "Signing in and your account",
   "tags": "sign in login code password temporary change lock account",
   "blocks": [
    [
     "p",
     "The program works with a personal account for each user. You sign in with your employee code and password."
    ],
    [
     "steps",
     [
      "Open the page and enter your employee code and password.",
      "The first time (or after your account is reset) you receive a temporary code with an expiry time from the super admin; after you enter it, the program asks you to set a new password.",
      "If you get the password wrong several times the account is locked, and only the super admin can unlock it from the \"Users & permissions\" screen."
     ]
    ],
    [
     "note",
     "Everything you do is logged under your name. Do not share your password with anyone."
    ]
   ]
  },
  "navigation": {
   "title": "Navigating the program",
   "tags": "side menu groups back forward home theme language",
   "blocks": [
    [
     "p",
     "The side menu is split into groups (Dashboards, Structure & headcount, Employee records, Recruitment, Time & leave, Payroll, Performance & development, Reports & alerts, System & data). One group is open at a time."
    ],
    [
     "kv",
     [
      [
       "Menu button (☰)",
       "Opens the side menu on mobile and small screens; the group you are in opens automatically."
      ],
      [
       "Back / forward buttons",
       "Take you to the previous page or forward, just like a browser."
      ],
      [
       "عربي / English",
       "Switches the language of the whole interface."
      ],
      [
       "☀ / ☾",
       "Switches between light and dark mode."
      ],
      [
       "Print",
       "Prints the current page (needs the print permission)."
      ],
      [
       "Refresh ↻",
       "Re-reads the data (in case someone else changed it)."
      ],
      [
       "Apps home page",
       "The squares icon at the top of the menu takes you to a page that gathers all the apps."
      ]
     ]
    ],
    [
     "p",
     "The groups and screens you see depend on your permissions; a screen you have no permission for is not shown at all."
    ]
   ]
  },
  "search": {
   "title": "Global search (Ctrl+K)",
   "tags": "global search keyboard shortcut employee screen",
   "blocks": [
    [
     "p",
     "From anywhere in the program press Ctrl+K (or Cmd+K) to open global search. Type an employee code, a name or a screen name, then click a result to open it directly."
    ]
   ]
  },
  "cards-filter": {
   "title": "Cards that filter tables",
   "tags": "cards filter status table clear filter",
   "blocks": [
    [
     "p",
     "The number cards at the top of many screens are not just for display: a card that has a status (open, overdue, approved, rejected…) can be clicked to filter the table below it by that status."
    ],
    [
     "list",
     [
      "The active card is highlighted, and an \"Active filter\" bar appears above the table showing the number of rows displayed and a \"Clear filter\" button.",
      "Clicking the same card again cancels the filter.",
      "On some screens (Performance Center, Workforce sync, Employee directory) the card cycles through two states: complete, then incomplete, then off.",
      "The filter works together with the search and filters already on the screen, and is not kept when you move to another screen.",
      "The numbers on the cards do not change when you filter."
     ]
    ],
    [
     "p",
     "Screens whose cards filter: Performance Center (overview, appraisals, control and training needs), Workforce sync, Employee directory, Employee lifecycle, Clearance dashboard, Job descriptions, Leave balances, My tasks, Mobile clock-in, Requests, Portal reports, Disciplinary actions (OHS), Assets, Pre-close payroll review, Payroll exceptions and their action follow-up, Change review, and Corrective actions."
    ],
    [
     "note",
     "Cards that hold financial figures or totals (net pay, taxes, averages) do not filter because they are not statuses."
    ]
   ]
  },
  "permissions": {
   "title": "Permission levels",
   "tags": "permissions read write hidden export delete print upload super admin",
   "blocks": [
    [
     "p",
     "The super admin sees and edits everything. For other users you set permissions from the \"Users & permissions\" screen."
    ],
    [
     "kv",
     [
      [
       "Hidden",
       "The screen is not shown to the user."
      ],
      [
       "Read",
       "The user can only view the screen; a 🔒 \"View only\" mark appears and buttons that change data are hidden."
      ],
      [
       "Write",
       "The user can view, edit and save."
      ]
     ]
    ],
    [
     "p",
     "On top of screen level there are 6 action permissions granted separately:"
    ],
    [
     "kv",
     [
      [
       "Export to Excel",
       "The export button on any Excel file."
      ],
      [
       "Delete",
       "Any delete or empty button."
      ],
      [
       "Bulk actions",
       "Editing or acting on a group of employees at once."
      ],
      [
       "Print",
       "Print buttons and save as PDF."
      ],
      [
       "Upload & import files",
       "Uploading files and importing data."
      ],
      [
       "User guide",
       "Opening this guide. The super admin sees it automatically; any other user must be granted this permission."
      ]
     ]
    ]
   ]
  },
  "versions": {
   "title": "Version number and updating",
   "tags": "version release update refresh Ctrl+Shift+R Code.gs",
   "blocks": [
    [
     "p",
     "Every change to the program has a version number in the format Flex-HRMIS_ then the date (day month year) then a letter, for example Flex-HRMIS_221226a."
    ],
    [
     "list",
     [
      "The page, the portal and the backend (Code.gs) each have their own version number.",
      "The published backend version must match what the page expects; if it differs, the page warns you that the backend is out of date.",
      "After any new upload to GitHub wait about a minute, then do a full page refresh with Ctrl+Shift+R."
     ]
    ],
    [
     "warn",
     "When you publish Code.gs in Apps Script use Deploy → Manage deployments → Edit → New version → Deploy, and do not use \"New deployment\" so that the service link does not change."
    ]
   ]
  },
  "sources": {
   "title": "Source files and data",
   "tags": "Excel Workforce Time Management Performance Payroll sources settings",
   "blocks": [
    [
     "p",
     "The program reads company data from Excel files that you choose in Settings and sources (from the \"System & data\" menu): the Workforce file, the Time Management file, the Performance Management file, and the Payroll file."
    ],
    [
     "list",
     [
      "Files are read in the browser on your device and are not uploaded to GitHub.",
      "Some screens write straight into the file (such as Performance Center), and the file must be closed in Excel at save time.",
      "You must choose the files again if the browser was closed or the page was reloaded."
     ]
    ],
    [
     "warn",
     "Never put employee files (Excel or CSV) or the Firebase key file on GitHub. The repository is public."
    ]
   ]
  },
  "dash": {
   "title": "Executive overview",
   "tags": "executive dashboard PMS payroll plant PPT",
   "blocks": [
    [
     "p",
     "The executive dashboard brings together performance, development and payroll by plant."
    ],
    [
     "kv",
     [
      [
       "Performance cards",
       "Employees in the PMS file, appraisal records, goal setting, average final score, approved appraisals, open training needs, competency gaps and training hours."
      ],
      [
       "Performance & development by plant",
       "A table and charts comparing the plants."
      ],
      [
       "Payroll dashboard",
       "Total payroll and net payable by department in EGP, and the current payroll period."
      ],
      [
       "Export this dashboard to PPT",
       "Produces a PowerPoint presentation from the dashboard."
      ],
      [
       "Open payroll engine",
       "Takes you straight to the payroll calculation screen."
      ]
     ]
    ],
    [
     "p",
     "The scope shown (the whole company or a specific plant) is written above the dashboard."
    ]
   ]
  },
  "exec": {
   "title": "HR overview",
   "tags": "HR dashboard vacancies active payroll close CAPA quick actions",
   "blocks": [
    [
     "p",
     "The HR executive dashboard: workforce figures, the state of data sources and payroll-close control."
    ],
    [
     "kv",
     [
      [
       "Cards",
       "Employee records, active employees, approved positions, vacancies, net payroll payable, overtime hours, PMS employees and checklist items."
      ],
      [
       "Data source status by plant",
       "Shows which files loaded and which did not."
      ],
      [
       "Payroll close control and CAPA",
       "Company-wide numbers of open and overdue exceptions and CAPA actions, with buttons to open the pre-close review, exceptions and the CAPA log."
      ],
      [
       "Quick actions",
       "Shortcuts to employees, attendance, performance, training and HR alerts."
      ],
      [
       "Export report by plant",
       "Produces an Excel file with the figures for each plant."
      ]
     ]
    ],
    [
     "note",
     "The counts represent the records available after applying the employee's Home Plant to the codes, and may differ from the raw count in the file."
    ]
   ]
  },
  "multiplant": {
   "title": "Company and plants",
   "tags": "plants Home Plant department scope assign employees Multi-Plant",
   "blocks": [
    [
     "p",
     "Here you define the company and the plants and set which plant (Home Plant) each employee belongs to. This affects every dashboard and report filtered by plant."
    ],
    [
     "kv",
     [
      [
       "Company details",
       "Company name and general settings."
      ],
      [
       "Workforce summary by plant",
       "The figures of each plant."
      ],
      [
       "Department scope",
       "Set which departments belong to each plant, with a \"Save scope settings\" button."
      ],
      [
       "Assign employees to plants",
       "Set the plant for each employee, then \"Save employee assignments\"."
      ],
      [
       "Position assignments",
       "Set a plant for a whole position, then \"Save position assignments\"."
      ],
      [
       "Export Multi-Plant settings",
       "Produces the settings as an Excel file."
      ],
      [
       "Safely migrate the Workforce file",
       "Prepares the workforce file to work with the plant system."
      ]
     ]
    ],
    [
     "warn",
     "Change assignments carefully: every dashboard filtered by plant is affected immediately."
    ]
   ]
  },
  "org": {
   "title": "Organization chart",
   "tags": "org chart managers hierarchy PowerPoint",
   "blocks": [
    [
     "p",
     "A drawing of the company structure with departments, heads and reporting lines. It is built from the employee data and the \"Reports To\" field."
    ],
    [
     "list",
     [
      "You can open each department and see its team.",
      "Non-officer staff (BO) have a separate view.",
      "You can export the chart as a PowerPoint file with images; the export may take a minute and a notice appears while it is prepared."
     ]
    ]
   ]
  },
  "mpplan": {
   "title": "Manpower plan",
   "tags": "Manpower Plan approved current vacancies critical expat local central departments",
   "blocks": [
    [
     "p",
     "The Manpower Plan: how many positions are approved, how many are currently filled and how many are vacant."
    ],
    [
     "kv",
     [
      [
       "Approved",
       "Number of approved positions."
      ],
      [
       "Current",
       "Number of current employees in the positions."
      ],
      [
       "Vacancies",
       "Approved minus current."
      ],
      [
       "Completion",
       "The filled share of approved."
      ],
      [
       "Critical positions (high priority)",
       "Positions whose priority is high."
      ],
      [
       "Local / Expat / Expat ratio",
       "Distribution of current employees by classification."
      ]
     ]
    ],
    [
     "p",
     "It has filters (department, group, position) and an \"Update from the Workforce file\" button, \"+ Add position\", edit and delete row, defining the central departments and \"Write CORPORATE to the Workforce file\", and Excel export."
    ],
    [
     "note",
     "The data is read from the Manpower Plan sheet in the Workforce file, and edits made here are written to the file."
    ]
   ]
  },
  "emps": {
   "title": "Employee directory",
   "tags": "employees directory search filter local expat export actions on selected",
   "blocks": [
    [
     "p",
     "The list of all employees from the Workforce file. Double-clicking a row opens the employee file."
    ],
    [
     "kv",
     [
      [
       "Cards",
       "Current employees, total records, local, expat. Clicking a card filters the table (and total records clears the filter)."
      ],
      [
       "Search and filters",
       "Search by code, name or any field, and filter by department, status, classification and plant."
      ],
      [
       "+ Add employee",
       "Opens a new employee form."
      ],
      [
       "Employee data check",
       "A data quality check."
      ],
      [
       "Systems reconciliation",
       "Reconciles codes between systems."
      ],
      [
       "Employee lifecycle",
       "Current headcount, joiners and leavers."
      ],
      [
       "Export employee directory / portal data",
       "Excel export."
      ],
      [
       "Auto-assign direct manager",
       "Fills \"Reports To\" for employees using an automatic rule."
      ],
      [
       "Change log and change review",
       "Opens the change log and its review screen."
      ],
      [
       "Actions on selected ▾",
       "A menu of actions on the employees you ticked (bulk actions, needs that permission)."
      ]
     ]
    ],
    [
     "p",
     "You can change the displayed columns from the \"Columns\" button."
    ]
   ]
  },
  "emp": {
   "title": "Employee file",
   "tags": "employee file personal organization attendance performance qualifications experience documents separation",
   "blocks": [
    [
     "p",
     "The full employee file in tabs:"
    ],
    [
     "kv",
     [
      [
       "Personal and job data",
       "Name, code, position, department, hire and the rest of the data."
      ],
      [
       "Structure",
       "The direct manager and direct reports."
      ],
      [
       "Attendance and leave",
       "Absence days by payroll month, leaves and missions."
      ],
      [
       "Performance",
       "The employee's performance data."
      ],
      [
       "Qualifications and documents",
       "Qualifications and documents."
      ],
      [
       "Work experience",
       "Saved in the \"Work Experience\" sheet inside the Workforce file (with a backup before), and the portal reads from it."
      ]
     ]
    ],
    [
     "p",
     "The page also has \"Record separation\" and \"Documents\" buttons, adding a note and adding a task, and a log of the employee's last 20 changes (local, not a central audit log)."
    ],
    [
     "note",
     "Editing and saving need write permission on the screen."
    ]
   ]
  },
  "empnew": {
   "title": "Adding a new employee",
   "tags": "new employee add register hire",
   "blocks": [
    [
     "p",
     "A form for adding a new employee to the Workforce file."
    ],
    [
     "steps",
     [
      "From the employee directory click \"+ Add employee\".",
      "Fill in the required data and choose from the lists (department, position, grade…).",
      "Click \"Save\". If the lists did not load, \"Could not load the lists\" appears; refresh the page."
     ]
    ]
   ]
  },
  "orientation": {
   "title": "New hire orientation",
   "tags": "orientation induction form signature sessions",
   "blocks": [
    [
     "p",
     "The new employee orientation form: employee data, the orientation plan, topics and signatures."
    ],
    [
     "list",
     [
      "You fill in the employee data and set the sessions, owners and dates.",
      "Signing is completed after each session.",
      "\"Print orientation form\" prints it, and \"Clear data\" empties the form.",
      "You can edit the program itself: departments, topics, order, dates and owners, and go back to the defaults."
     ]
    ]
   ]
  },
  "contracts": {
   "title": "Contracts",
   "tags": "contracts expiry renewal probation passed 30 60 90",
   "blocks": [
    [
     "p",
     "Follow-up of expired and soon-to-expire contracts and probation periods."
    ],
    [
     "kv",
     [
      [
       "Expired",
       "Contracts that have ended."
      ],
      [
       "Within 30 days",
       "Contracts ending within a month."
      ],
      [
       "31 to 60 / 61 to 90 days",
       "The later bands."
      ],
      [
       "Probation ending within 30 days",
       "Employees whose probation is about to end."
      ],
      [
       "Renew / renew selected",
       "Renew the contract of one employee or of a selected group."
      ],
      [
       "Passed / Not suitable",
       "The probation decision: Passed takes you to confirm passing the probation (Active)."
      ]
     ]
    ]
   ]
  },
  "separation": {
   "title": "Separation and probation",
   "tags": "separation resignation exit interview form 6 probation passed",
   "blocks": [
    [
     "p",
     "Separation is recorded from the employee file (\"Record separation\" button) and opens a screen with:"
    ],
    [
     "list",
     [
      "Exit interview: choose the reasons for leaving (more than one is possible) and they are saved with the separation record.",
      "Separation documents and Form 6, and you can print both together.",
      "Interview statistics: the number of interviews, those with recorded reasons, and the most frequent reason."
     ]
    ],
    [
     "p",
     "And confirming probation passed (a separate screen): \"Save and confirm Active\" turns the employee to active after passing the probation."
    ]
   ]
  },
  "life": {
   "title": "Employee lifecycle",
   "tags": "lifecycle current headcount joiners separated end of service",
   "blocks": [
    [
     "p",
     "Shows employees by status: current headcount, upcoming joiners (hire date not yet reached), and inactive or separated."
    ],
    [
     "list",
     [
      "The cards on the screen change the \"Show records\" filter when you click them.",
      "From each row you can open the employee file or record a separation.",
      "\"Export separation log\" produces an Excel file.",
      "Below the table are the exit interview statistics."
     ]
    ]
   ]
  },
  "clearance": {
   "title": "Clearance",
   "tags": "clearance items complete not required follow-up",
   "blocks": [
    [
     "p",
     "Clearance items for inactive employees: each item has a status, an owner, a date and notes."
    ],
    [
     "list",
     [
      "Choose the employee from the list, update the status of each item, then \"Save\".",
      "Cards: inactive employees, complete/not required items, and items needing action.",
      "\"Follow-up dashboard\" opens the follow-up of all employees.",
      "\"Export clearance log\" produces an Excel file."
     ]
    ]
   ]
  },
  "clrdash": {
   "title": "Clearance follow-up",
   "tags": "clearance dashboard overdue not started complete",
   "blocks": [
    [
     "p",
     "A dashboard that gathers the clearance status of all employees."
    ],
    [
     "kv",
     [
      [
       "Total employees",
       "All employees in scope."
      ],
      [
       "Clearance complete",
       "Employees who finished all items."
      ],
      [
       "No action started",
       "Employees with no item moved."
      ],
      [
       "Items still needing follow-up",
       "Pending items."
      ],
      [
       "Overdue items",
       "Items past their due date."
      ]
     ]
    ],
    [
     "p",
     "Each card changes the \"Show\" filter of the employees, and you can export the follow-up list or open the clearance actions."
    ]
   ]
  },
  "unified": {
   "title": "Unified tasks and actions log",
   "tags": "tasks unified actions CAPA exceptions corrective owner priority",
   "blocks": [
    [
     "p",
     "One log that gathers follow-up tasks linked to CAPA records, payroll exceptions and HR corrective actions. Linking does not change the status of the original source."
    ],
    [
     "kv",
     [
      [
       "Cards",
       "Total tasks, open, overdue, within 7 days, and without an owner."
      ],
      [
       "Create follow-up task",
       "Task title (required), link to a source record (optional), owner, due date, priority and extra references."
      ],
      [
       "Filter tasks",
       "Apply the filter and reset."
      ],
      [
       "Link / refresh action sources without duplicates",
       "Collects actions from the sources without duplicating an existing task."
      ]
     ]
    ],
    [
     "note",
     "If the source is already linked to an old task no new task is created; references are added to the existing task."
    ]
   ]
  },
  "hcac": {
   "title": "Corrective actions and effectiveness",
   "tags": "corrective actions effectiveness review ineffective overdue",
   "blocks": [
    [
     "p",
     "A unified follow-up dashboard for corrective actions, their due dates and effectiveness reviews. It depends on the current local records and is a follow-up tool, not a final decision."
    ],
    [
     "kv",
     [
      [
       "Total actions / open / overdue",
       "Execution status."
      ],
      [
       "Effectiveness reviews due and within 7 days",
       "Effectiveness review dates."
      ],
      [
       "Effective / ineffective / unconfirmed result",
       "The review outcome."
      ]
     ]
    ],
    [
     "p",
     "Cards: within 7 days, effectiveness unconfirmed, ineffective result, effective result and completed actions, filter the follow-up list. It also has \"Export executive report\"."
    ]
   ]
  },
  "review": {
   "title": "Data change requests and review",
   "tags": "review changes need review follow-up change log",
   "blocks": [
    [
     "p",
     "Reviews the sessions in which employee data was edited."
    ],
    [
     "kv",
     [
      [
       "Needs review / needs follow-up / reviewed",
       "The status of each edit session. Their cards filter the list."
      ],
      [
       "Mark as reviewed",
       "Considers the session reviewed."
      ],
      [
       "Needs follow-up",
       "Flags the session for follow-up."
      ],
      [
       "Return to review list",
       "Puts it back to review."
      ],
      [
       "Export review log",
       "Excel."
      ]
     ]
    ],
    [
     "p",
     "It also has an \"Employee change log\" screen showing the number of edit operations, the fields changed and the employees affected."
    ]
   ]
  },
  "empdq": {
   "title": "Employee data quality check",
   "tags": "data quality check critical warning missing data",
   "blocks": [
    [
     "p",
     "Checks employee data and gives graded results: critical cases, warnings and needs review. Fix the data in the employee file or the Workforce file and check again."
    ],
    [
     "list",
     [
      "\"Export check results\" produces an Excel file.",
      "\"Back to employees\" returns you to the directory."
     ]
    ]
   ]
  },
  "efile": {
   "title": "Employee documents and e-file",
   "tags": "documents images folder print letter",
   "blocks": [
    [
     "p",
     "Two screens: the e-file (images of documents from a folder) and employee documents (letters and data placed into templates)."
    ],
    [
     "list",
     [
      "Choose the files folder from \"Choose folder\" (or \"Change files folder\").",
      "You can select all and print the selection or all images.",
      "In documents: the letter type, the addressee, and refresh from the Workforce file."
     ]
    ]
   ]
  },
  "rec": {
   "title": "Manpower requests and vacancies",
   "tags": "vacancies hiring requests approved positions completion critical applicants",
   "blocks": [
    [
     "p",
     "The vacancies and recruitment dashboard: approved positions, current headcount, vacancies, completion rate, critical vacancies, open hiring requests and applicants."
    ],
    [
     "list",
     [
      "From the same page you can go to \"All candidates\" or \"Upload CVs\".",
      "\"View candidates\" opens the candidates of a specific request.",
      "Data comes from the Recruitment file and the manpower plan."
     ]
    ]
   ]
  },
  "cand": {
   "title": "Candidates and hiring",
   "tags": "candidates CV resume evaluation stages interview offer",
   "blocks": [
    [
     "p",
     "The list of all candidates with their status and stage. You can open any candidate and see:"
    ],
    [
     "kv",
     [
      [
       "Application data",
       "The applicant's data."
      ],
      [
       "CV",
       "Shows the CV."
      ],
      [
       "Evaluation stages",
       "The result of each stage (interview, offer, hire date…)."
      ],
      [
       "Edit applicant data and evaluation",
       "Edit and save."
      ],
      [
       "Log and follow-up",
       "Notes and tasks linked to the candidate."
      ]
     ]
    ],
    [
     "list",
     [
      "The \"Previous candidate\" and \"Next\" buttons move you between candidates.",
      "\"Next step\" shows what is required next.",
      "\"Candidate evaluation form\" prints the evaluation form.",
      "\"Register new candidate\" adds a candidate to a hiring request."
     ]
    ],
    [
     "note",
     "Data is written to the Recruitment file; close it in Excel before saving."
    ]
   ]
  },
  "tmx": {
   "title": "Attendance (Time Management engine)",
   "tags": "attendance punches Raw Log Daily Attendance import device reconciliation exceptions penalties schedule",
   "blocks": [
    [
     "p",
     "The page calculates Daily Attendance with the same logic as the Excel macro from the Raw Log, and writes to no file except when you import and save. Start by choosing the Time Management file."
    ],
    [
     "kv",
     [
      [
       "Attendance dashboard",
       "A summary of statuses, departments and the effect of the import."
      ],
      [
       "Employee attendance",
       "The record of one employee over a period."
      ],
      [
       "Daily Attendance (calculated)",
       "The calculated daily table."
      ],
      [
       "Device file check",
       "Checks the device punch file before import: number of punches, employees, the period, new and already existing."
      ],
      [
       "Raw Log health",
       "Checks duplicate punches (same second or one second apart) and codes that are not in Employees."
      ],
      [
       "Reconcile with Excel",
       "Compares the page rows with the Excel rows (Excel only, page only, different columns)."
      ],
      [
       "Exceptions",
       "Cases needing review."
      ],
      [
       "Penalties",
       "Lateness and penalty violations and what is cut to the monthly limit."
      ],
      [
       "Work schedule",
       "Shifts by schedule type."
      ]
     ]
    ],
    [
     "steps",
     [
      "Choose the device file from \"Choose device file\" and review the check report.",
      "Click \"Import and save\" to add the new punches to the Raw Log.",
      "Click \"Build Daily Attendance from current Raw Log\".",
      "Review the exceptions and penalties and export the reports if needed."
     ]
    ],
    [
     "warn",
     "The import writes to the attendance file. Close the file in Excel before \"Import and save\"."
    ]
   ]
  },
  "shift": {
   "title": "Shifts",
   "tags": "shifts schedule Employee Setup schedule type",
   "blocks": [
    [
     "p",
     "Current employees by schedule type in \"Employee Setup\" of the attendance file. It has a current employees card and Excel export."
    ]
   ]
  },
  "leave": {
   "title": "Leave and missions",
   "tags": "leave missions annual balance casual official compensatory",
   "blocks": [
    [
     "p",
     "Leaves and missions recorded in the Leaves sheet of the Time Management file. Recording, editing and cancelling are done from here."
    ],
    [
     "kv",
     [
      [
       "Cards",
       "Number of leave records, total days, days within the period, and employees on leave today."
      ],
      [
       "Leave balances",
       "\"Calculate balances\" calculates the balance up to a date you set: included employees, earned days, taken days and negative balance. The cards (negative, low, not yet entitled) filter the table."
      ],
      [
       "Official holidays",
       "\"Add official holiday\" or \"Load Egyptian official holidays\" for the current year."
      ],
      [
       "Compensatory leave for office staff",
       "One day for each set of overtime hours, one day for each rest day worked, and one day for each official holiday worked."
      ]
     ]
    ],
    [
     "list",
     [
      "Filters by type, search and period.",
      "Writing to the file requires choosing the Time Management file and closing it in Excel.",
      "\"Refresh control panel\" updates the attendance file after an edit."
     ]
    ]
   ]
  },
  "lvrecon": {
   "title": "Leave request reconciliation",
   "tags": "reconciliation leave requests portal attendance file",
   "blocks": [
    [
     "p",
     "Compares the approved requests in the requests portal with the Leaves sheet in the loaded attendance file. Matching is by code and start and end date, and nothing is changed automatically in any file."
    ],
    [
     "kv",
     [
      [
       "Matched",
       "The request found its record in attendance."
      ],
      [
       "Approved request not in attendance",
       "The request is approved but not recorded in attendance."
      ],
      [
       "Attendance record without a matching request",
       "A leave in attendance with no request."
      ],
      [
       "Total records compared",
       "All rows."
      ]
     ]
    ],
    [
     "p",
     "\"Load / refresh from the portal\" fetches the requests, and \"Export reconciliation and leave balance\" produces an Excel file. Balances are shown as they are in the report extracted from the file and no new balance is calculated."
    ]
   ]
  },
  "tmsettings": {
   "title": "Attendance settings",
   "tags": "attendance settings link Time Management file save Excel",
   "blocks": [
    [
     "p",
     "Settings of the attendance file. \"Choose / link Time Management file\" links the file, and after editing use \"Save changes to Excel\"."
    ]
   ]
  },
  "tmreports": {
   "title": "Attendance and leave reports",
   "tags": "monthly attendance report leave report chart",
   "blocks": [
    [
     "p",
     "The monthly attendance report and the leave report: tables and charts, with an Excel export button on each."
    ]
   ]
  },
  "payengine": {
   "title": "Payroll calculation",
   "tags": "payroll engine Payroll net Gross-up tax insurance import cash bank",
   "blocks": [
    [
     "p",
     "The payroll engine works on the structure and rules of the Flex PET Local Payroll.xlsx file. Data is saved locally in the browser."
    ],
    [
     "steps",
     [
      "\"Import Payroll Excel file\" or \"Import month payroll\".",
      "Review the payroll cycle settings (source of days and overtime, payment method).",
      "Review the employee data and monthly inputs, edit, and save with \"Save employee data and settings\".",
      "\"Recalculate payroll\" then \"Export payroll sheet\"."
     ]
    ],
    [
     "kv",
     [
      [
       "Cards",
       "Included employees, target net before gross-up, total calculated payroll, income tax, total paid and cash."
      ],
      [
       "Payslip details",
       "The pay details of the selected employee and the entitlements that go into the target net."
      ]
     ]
    ],
    [
     "note",
     "Rates are entered as decimals: 11% is written 0.11. Tax brackets come from Settings in the Excel file."
    ]
   ]
  },
  "payslip": {
   "title": "Payslip",
   "tags": "payslip print PDF",
   "blocks": [
    [
     "p",
     "The same layout as the Payslip sheet in the Local Payroll file for each employee imported into the payroll engine. Choose the month and the employee, then \"Print / save PDF\". If no file is imported it asks you to import the payroll file first."
    ]
   ]
  },
  "pay": {
   "title": "Payroll checks",
   "tags": "payroll checks CHECK payroll file healthy needs action",
   "blocks": [
    [
     "p",
     "Shows the checks of the payroll file: the number of checks, healthy, needing action, and informational, with notes such as employees without an account number or leaving soon."
    ]
   ]
  },
  "payreview": {
   "title": "Pre-close payroll review",
   "tags": "pre-close review checklist 26 25 requests attendance reconciliation",
   "blocks": [
    [
     "p",
     "Reviews leave and mission requests and attendance records within the payroll cycle (from the 26th to the 25th). It is an alert and reconciliation page only and does not calculate net pay."
    ],
    [
     "kv",
     [
      [
       "Cards",
       "Matched records, needing action, needing review, informational. They filter the review results table."
      ],
      [
       "Period",
       "From date and to date, then \"Apply period\"."
      ],
      [
       "Payroll close checklist",
       "Customizable items for each period; each item has a status, an owner and a note, then \"Save\". Statuses are kept in the browser and are not an official approval."
      ],
      [
       "Export",
       "The payroll review or the full close pack."
      ]
     ]
    ],
    [
     "warn",
     "Records not linked to an approved request are not necessarily errors; they may be historical or entered manually. Review them before closing."
    ]
   ]
  },
  "payexc": {
   "title": "Payroll exceptions",
   "tags": "payroll exceptions priority owner open overdue critical",
   "blocks": [
    [
     "p",
     "Follow open exceptions by priority, owner and due date. The numbers come from the local record of the selected period and are not an official approval."
    ],
    [
     "kv",
     [
      [
       "Cards",
       "Total exceptions, open, overdue, critical open and high priority. Clicking a card applies the same filter as the buttons below it."
      ],
      [
       "Add exception",
       "Records a new exception with a title, priority, owner, date and a corrective action."
      ],
      [
       "Import open results",
       "Brings the open pre-close review results in as exceptions."
      ]
     ]
    ]
   ]
  },
  "payactions": {
   "title": "Payroll corrective actions",
   "tags": "follow-up weekly actions due overdue no owner",
   "blocks": [
    [
     "p",
     "The weekly follow-up list: open actions, overdue, due within 7 days, and without an owner, with a summary by owner and follow-up guidance. \"Export weekly report\" produces an Excel file."
    ]
   ]
  },
  "paytrend": {
   "title": "Exception trends",
   "tags": "trends recurring categories compare periods",
   "blocks": [
    [
     "p",
     "Compares the records saved for each payroll period and groups exceptions into indicative categories. A category counts as recurring if it appears in at least two different periods. Classification is automatic and needs human review."
    ]
   ]
  },
  "paycapa": {
   "title": "CAPA plan",
   "tags": "CAPA corrective preventive root cause effectiveness RPN",
   "blocks": [
    [
     "p",
     "A local log to investigate root causes and define correction and prevention actions and verify effectiveness."
    ],
    [
     "kv",
     [
      [
       "Cards",
       "Total CAPA, open, overdue, needing effectiveness verification, effectiveness proven, period checks, recurrence observed, and high risks (RPN)."
      ],
      [
       "Recurring categories",
       "Categories that appeared in at least two periods; you can turn them into CAPA after reviewing the facts."
      ],
      [
       "Add CAPA / export CAPA",
       "Record and export."
      ]
     ]
    ],
    [
     "note",
     "Create a CAPA after reviewing the facts and investigating the root cause, not merely because a recurring category appeared."
    ]
   ]
  },
  "pmx-cycle": {
   "title": "The appraisal cycle from start to finish",
   "tags": "appraisal cycle steps KRA KPI goals results competencies approval",
   "blocks": [
    [
     "p",
     "The performance system is built on an Excel file called Performance Management System; it is the single source for the final score, competencies, appraisal and training. The Performance Center in the program reads the file and writes to it, and the portal shows the employee his result."
    ],
    [
     "steps",
     [
      "Employee sync: from \"Performance Center → Control\" load the Workforce file, preview the sync and then run it to add new people and mark those who left.",
      "Goal setting: make sure every employee has KPIs whose weights total 100 and the \"Goal setting complete\" card reaches 100%.",
      "If goals come from managers' proposals and the job description in HRMIS: \"Pull approved KPIs\" writes them into the KPI Library in the file.",
      "Result readings: the manager or HR enters the monthly readings from the portal, then \"Pull readings\" writes them into Monthly Actuals.",
      "Competency assessment: from \"Employee file (entry)\".",
      "Close the quarter after its results are complete, then approve each employee's appraisal.",
      "\"Push Portal Data\" sends the results to the portal so the employee sees them with the last update date."
     ]
    ],
    [
     "note",
     "Try the cycle on one employee first before running it on everyone."
    ]
   ]
  },
  "pmx": {
   "title": "Performance Center",
   "tags": "Performance Center PMX tabs overview appraisals employee file control training needs",
   "blocks": [
    [
     "p",
     "The Performance Center loads the Performance Management System file and shows it in 5 tabs. Any save writes to the file directly, and the file must be closed in Excel."
    ],
    [
     "kv",
     [
      [
       "Overview and reports",
       "Cards: employees, goal setting complete, Q1 to Q4 results, competency assessment, average final score, approved appraisals. Each card (except the average) filters employees by complete then incomplete. Below are the rating distribution, a table by department and an export of appraisal results."
      ],
      [
       "Appraisals",
       "A table of all employees with goals, scores, rating, approval and a form button. Filters: search, department, rating, approval, plant, and the card filter."
      ],
      [
       "Employee file (entry)",
       "You enter KPI results and the competency assessment for one employee, and approve the appraisal or reopen it."
      ],
      [
       "Control",
       "Review quarters (close and reopen), approval, Workforce sync, pull KPIs and readings, and print forms."
      ],
      [
       "Training needs",
       "KPIs below the threshold and competencies with a low rating, with the development action."
      ]
     ]
    ],
    [
     "warn",
     "Close the performance file in Excel before any save or sync, and after you open it again from the program pull the readings again."
    ]
   ]
  },
  "pmx-sync": {
   "title": "Employee sync from the Workforce file",
   "tags": "sync Workforce new Left under 3 months no KPI",
   "blocks": [
    [
     "p",
     "In \"Control\" choose the Workforce file, then \"Preview sync\" (no writing), then \"Run sync\"."
    ],
    [
     "kv",
     [
      [
       "Active + Probation",
       "The number of eligible employees in Workforce."
      ],
      [
       "New employees to be added",
       "They will be added to the performance file with their KPIs and competency rows."
      ],
      [
       "To be updated",
       "Existing, with the number of job changes (KPIs do not change)."
      ],
      [
       "To be marked Left",
       "Employees who left; their data is kept."
      ],
      [
       "Under 3 months",
       "Employees who have not yet completed the required period before entering the performance system."
      ],
      [
       "Employees without KPIs",
       "Eligible but with no KPIs assigned to their position; they are recorded in the Sync Log."
      ]
     ]
    ],
    [
     "p",
     "Each card shows its employees table below it, and clicking it again brings back all sections."
    ],
    [
     "warn",
     "Running it writes to the performance file directly and asks for your confirmation before it starts."
    ]
   ]
  },
  "pmx-pull": {
   "title": "Pulling KPIs and readings into the file",
   "tags": "pull KPI Library Monthly Actuals readings approved KPIs",
   "blocks": [
    [
     "p",
     "Two cards in \"Control\" connect HRMIS data (the service) to the Excel file:"
    ],
    [
     "kv",
     [
      [
       "Pull approved KPIs",
       "Writes the active and approved HRMIS KPIs into the KPI Library sheet: it updates the existing ones (weight, selection, target, unit, frequency and definition) and adds the new ones with a KRA number."
      ],
      [
       "Pull monthly readings",
       "Asks you for the year and writes only the empty monthly readings into Monthly Actuals."
      ]
     ]
    ],
    [
     "list",
     [
      "Proposed KPIs not yet converted to an approved KPI on a position are ignored.",
      "A KPI linked to a scope (section/unit) or without a position code is skipped.",
      "Readings: closed quarters are skipped, cells that already hold a value do not change, and quarterly and yearly readings are not pulled.",
      "The Monthly Actuals sheet must exist in the file."
     ]
    ],
    [
     "note",
     "You see a preview and the number to be written and confirm before writing. After pulling, run Refresh Targets in Excel so it reaches KPI Tracking."
    ]
   ]
  },
  "pms": {
   "title": "Appraisals (PMS)",
   "tags": "appraisals performance competencies approved goals",
   "blocks": [
    [
     "p",
     "A read-only dashboard that summarizes the performance file results: employees, goal setting, approved appraisals, competency assessment and open training needs. Entry itself is from the Performance Center."
    ]
   ]
  },
  "train": {
   "title": "Training and development",
   "tags": "training needs sessions attendance hours completed",
   "blocks": [
    [
     "p",
     "Training needs, sessions and the attendance log from the performance file: employees by plant, training needs (open/completed), scheduled company-level sessions, attendance records and training hours. Excel export is available."
    ]
   ]
  },
  "alerts": {
   "title": "Alerts and deadlines",
   "tags": "alerts deadlines contracts documents overdue today action log",
   "blocks": [
    [
     "p",
     "Gathers alerts: expiry dates of contracts and documents (from employee data, the Workforce file and the local documents log), delays and open actions."
    ],
    [
     "list",
     [
      "Alerts that are open, overdue, due today and within 7 days, and completed.",
      "You can record the reason for delay, a corrective action and a review of its effectiveness.",
      "Filters by type, employee, owner and status.",
      "A separate dashboard for expired documents with a band filter (expired, 0–30, 31–60, 61–90 days)."
     ]
    ],
    [
     "p",
     "There is also a \"Data alerts\" page (data quality): urgent, warning and informational cards, and clicking a card filters the level."
    ]
   ]
  },
  "tasks": {
   "title": "My tasks",
   "tags": "tasks follow-up open overdue today completed",
   "blocks": [
    [
     "p",
     "Tasks linked to employees, candidates and hiring requests. You add a task from the \"Log and follow-up\" box in any record, or from \"Actions on selected\" in the employee directory."
    ],
    [
     "list",
     [
      "Cards: open, overdue, due today, completed, and they filter the list.",
      "The owner filter.",
      "\"Done\" closes the task, \"Reopen\" brings it back, \"Delete\" removes it."
     ]
    ]
   ]
  },
  "wfrep": {
   "title": "Workforce reports",
   "tags": "workforce reports structure headcount",
   "blocks": [
    [
     "p",
     "A set of ready reports on workforce data that you export to Excel."
    ]
   ]
  },
  "hrappr": {
   "title": "HR approvals",
   "tags": "approval rejection portal requests mobile clock-in notification final decision",
   "blocks": [
    [
     "p",
     "The final decision on employee portal requests directly, without files. The employee receives a notification of the decision immediately."
    ],
    [
     "list",
     [
      "You enter your account from \"Sign in\" (you must have permission) and see the requests the manager approved and that await your decision.",
      "The \"Awaiting your decision\" card filters the waiting requests.",
      "\"Approve\" or \"Reject\" (rejection requires a note).",
      "\"Export approved punches\" and \"Add to the Workforce file\" for approved clock-in requests."
     ]
    ]
   ]
  },
  "hrrep": {
   "title": "Portal reports",
   "tags": "portal reports requests leave permissions overtime punch letters complaints",
   "blocks": [
    [
     "p",
     "All portal requests straight from the sheet: leaves, missions, permissions, missing punches, letters, overtime, hiring and complaints, according to your permission."
    ],
    [
     "kv",
     [
      [
       "Cards",
       "Total requests, approved, pending, rejected, withdrawn, and the totals of approved days and hours. The status cards filter the tables."
      ],
      [
       "Filters",
       "Period, from and to, report, department and status."
      ],
      [
       "Export",
       "Export all reports or a single report."
      ]
     ]
    ],
    [
     "p",
     "Complaints and suggestions have a reply and a status: new, under review, answered, closed."
    ]
   ]
  },
  "hrsync": {
   "title": "Push portal data",
   "tags": "push portal data Push Portal Data sync sheet employees leave attendance payroll performance",
   "blocks": [
    [
     "p",
     "Updates the employee portal data (employees, leaves, attendance, payroll, performance…) from the program files that are loaded. After HR pushes the month the employee sees his payslip, and performance appears with the \"Last data update\"."
    ]
   ]
  },
  "hrros": {
   "title": "Monthly work schedules",
   "tags": "monthly shift schedules approval apply",
   "blocks": [
    [
     "p",
     "The shift schedules managers send from the portal. You can open a schedule and approve or reject (rejection requires a note), and \"Load approved schedules and apply them\" to attendance, or \"Cancel apply\"."
    ]
   ]
  },
  "hrsv": {
   "title": "Surveys and tests",
   "tags": "survey poll test questions results score",
   "blocks": [
    [
     "p",
     "Create surveys, polls and tests for employees."
    ],
    [
     "steps",
     [
      "\"+ Survey\", \"+ Poll\" or \"+ Test\", or \"Use the template\".",
      "Add questions (\"+ Question\"): the question text and the choices (one choice per line).",
      "Publish, then \"Results\" shows how many it was sent to, how many answered, the average score and pass rate."
     ]
    ],
    [
     "p",
     "You can edit, copy and delete."
    ]
   ]
  },
  "hrgr": {
   "title": "Greetings and occasions",
   "tags": "greetings birthdays occasions card message",
   "blocks": [
    [
     "p",
     "Occasion and greeting messages shown to employees in the portal: a message/occasion, birthday greetings and a colleague greeting card. It has a preview, an image and an English version of the message if the employee's portal is in English."
    ]
   ]
  },
  "hras": {
   "title": "Assets",
   "tags": "assets custody receipt confirm return Excel import",
   "blocks": [
    [
     "p",
     "Assets handed over to employees."
    ],
    [
     "kv",
     [
      [
       "Cards",
       "Current assets, employees holding assets, awaiting receipt confirmation, and returned. Clicking \"Awaiting\" or \"Returned\" filters the table."
      ],
      [
       "+ Asset",
       "Record an asset for an employee."
      ],
      [
       "Import from Excel",
       "With \"Download Excel template with employee names\", and an option to notify employees of the new assets."
      ],
      [
       "Confirm receipt",
       "The employee confirms receipt of his asset from the portal."
      ]
     ]
    ]
   ]
  },
  "hrloan": {
   "title": "Loans",
   "tags": "loan installment postpone early settlement approval",
   "blocks": [
    [
     "p",
     "Loan requests and running loans."
    ],
    [
     "list",
     [
      "Cards: waiting requests, running loans, total remaining and this month's installments.",
      "Approve or reject the waiting requests.",
      "On a running loan: \"Postpone one month\", \"Early settlement\" and view the installments.",
      "\"Print form\" and Excel export, and save the loan settings."
     ]
    ]
   ]
  },
  "hrgarn": {
   "title": "Judicial deductions and debts",
   "tags": "judicial deductions garnishment alimony debt deduction",
   "blocks": [
    [
     "p",
     "Record judicial deductions and debts: the employee, type, deduction method, value (amount or percentage), from month to month (optional), and save the limits."
    ]
   ]
  },
  "hrohs": {
   "title": "Disciplinary actions (OHS)",
   "tags": "penalties safety violations delegation approval deduction days",
   "blocks": [
    [
     "p",
     "Penalties for safety and occupational health violations that managers propose from the portal."
    ],
    [
     "list",
     [
      "Cards: total, approved, pending, rejected and approved deduction days. Clicking a status card filters the details.",
      "Settings: define the team (departments or codes), the safety manager, the level at which an employee counts as a manager, and the violation types and limits.",
      "Delegate permissions from here."
     ]
    ],
    [
     "p",
     "The screen opens from \"Users & permissions\", not from the side menu."
    ]
   ]
  },
  "hrjd": {
   "title": "Job descriptions",
   "tags": "job description JD draft publish library",
   "blocks": [
    [
     "p",
     "Prepare the job description for each position and publish it to employees."
    ],
    [
     "steps",
     [
      "Choose the position from the list (filters: search, department, status).",
      "\"Regenerate content\" or edit it yourself, and add items.",
      "\"Save as draft\", then \"Preview\", then \"Publish to employees\". \"Unpublish\" returns it to a draft."
     ]
    ],
    [
     "kv",
     [
      [
       "Cards",
       "Positions, without a description, drafts, published. Clicking a card changes the status filter."
      ],
      [
       "Import as drafts",
       "Imports a job description library as drafts."
      ]
     ]
    ],
    [
     "p",
     "The published description appears to the employee in \"My profile → Job description\" in the portal."
    ]
   ]
  },
  "hrkpp": {
   "title": "KPI proposals",
   "tags": "KPI proposals managers approval return draft",
   "blocks": [
    [
     "p",
     "Managers propose KPIs for their positions, and HR reviews them here."
    ],
    [
     "list",
     [
      "\"Awaiting my decision\" filters the proposals that need your decision.",
      "\"Add the KPI\" or \"Approve directly\" turns the proposal into an approved KPI.",
      "Returning to the manager requires a note.",
      "You can start a proposal yourself and save it as a draft in the manager's name."
     ]
    ]
   ]
  },
  "hrkpi": {
   "title": "Performance KPIs",
   "tags": "KPI indicators weight target readings goals import library",
   "blocks": [
    [
     "p",
     "Define performance KPIs for each position: the name (Arabic and English), unit of measure, weight out of 100, frequency and targets."
    ],
    [
     "list",
     [
      "The maximum is 7 active KPIs per position (and scope) and the weights total no more than 100; the backend rejects any save that increases the violation.",
      "\"Targets and readings\" opens the targets and readings of each KPI.",
      "There is a library import from Excel (start the import), and an Excel export.",
      "The approved KPIs are the ones pulled into the performance file from \"Performance Center → Control\"."
     ]
    ],
    [
     "note",
     "The minimum of 4 KPIs and a total of exactly 100 are checked in goal-setting completeness, not at every single save."
    ]
   ]
  },
  "pset": {
   "title": "Portal settings",
   "tags": "employee portal settings activate accounts lock fingerprint device link code Settings",
   "blocks": [
    [
     "p",
     "Everything about the employee portal from one place. Changes are saved in the Settings sheet and take effect on the portal immediately without opening Code.gs."
    ],
    [
     "kv",
     [
      [
       "Cards",
       "Active employees, activated, not yet activated, locked, and fingerprint registered."
      ],
      [
       "Accounts",
       "Follow each employee's account status and unlock it."
      ],
      [
       "Create a link code for a new device",
       "Produces a link code for the device."
      ],
      [
       "Test connection and load settings",
       "Make sure the service is running."
      ],
      [
       "Other details",
       "Mobile clock-in rules, alerts and email messages, and the employee sign-in log."
      ]
     ]
    ]
   ]
  },
  "mphone": {
   "title": "Mobile clock-in",
   "tags": "mobile clock-in attendance departure location GPS range review approval",
   "blocks": [
    [
     "p",
     "The clock-ins that office employees recorded from their phones in the portal. Those outside the range or without a location wait for your decision."
    ],
    [
     "kv",
     [
      [
       "Cards",
       "Needs review, within range, approved, rejected, and warnings. Clicking a card filters the table."
      ],
      [
       "Approve / reject",
       "You select rows and approve or reject."
      ],
      [
       "Add to the attendance punch log / export",
       "You enter the approved punches into the attendance log or produce an Excel file for attendance."
      ],
      [
       "Photo",
       "The selfie photo, if present."
      ]
     ]
    ]
   ]
  },
  "masterdata": {
   "title": "Master data",
   "tags": "master data lists departments positions",
   "blocks": [
    [
     "p",
     "Manage the master data on which the rest of the screens are built."
    ]
   ]
  },
  "setlists": {
   "title": "Settings lists",
   "tags": "lists departments sections units positions grades unify",
   "blocks": [
    [
     "p",
     "Manage the lists of departments, sections, units, positions and grades that appear in the dropdown lists across the program."
    ],
    [
     "list",
     [
      "Add a department, section, unit, position or grade, or edit the name.",
      "\"Unify and save lists\" unifies the main lists.",
      "Deleting requires the delete permission and the program prevents it if the item is in use."
     ]
    ]
   ]
  },
  "linkaudit": {
   "title": "Code reconciliation between systems",
   "tags": "reconciliation employee codes workforce attendance performance critical review info",
   "blocks": [
    [
     "p",
     "Compares employee codes between the Workforce file, the attendance file and the performance file and produces graded results: critical, for review, information."
    ],
    [
     "p",
     "Cards: Workforce codes, attendance codes, performance codes, and reconciliation results. \"Export reconciliation results\" produces an Excel file."
    ]
   ]
  },
  "sysaudit": {
   "title": "System audit",
   "tags": "audit check storage source files data model",
   "blocks": [
    [
     "p",
     "Safe local checks: \"Run local checks\" tests writing, reading and deleting a temporary key and compares the loaded model with the saved one, without changing your data. It has the status of source files, required manual tests and an export of the audit report."
    ]
   ]
  },
  "files": {
   "title": "Settings and sources",
   "tags": "settings sources files Workforce Time Management Performance Payroll choose file Service version",
   "blocks": [
    [
     "p",
     "Here you choose the source files and see the status of each file, and the service link settings. The \"Service version\" number shows the version of the backend the page is connected to."
    ]
   ]
  },
  "users": {
   "title": "Users & permissions",
   "tags": "users permissions temporary code unlock delete account super admin delegation",
   "blocks": [
    [
     "p",
     "For the super admin only. You create accounts for program users and set each user's permissions."
    ],
    [
     "steps",
     [
      "\"Create account\": choose the employee and a permission template, or set the permissions yourself.",
      "The program gives you a temporary code; copy it and hand it to the user; it has an expiry time.",
      "For each screen set: hidden, read or write, then the action permissions (export, delete, bulk actions, print, upload, user guide)."
     ]
    ],
    [
     "kv",
     [
      [
       "New temporary code",
       "Produces a new code if the user forgot."
      ],
      [
       "Unlock",
       "Opens an account locked after failed attempts."
      ],
      [
       "Sign out of his devices",
       "Ends all of the user's sessions."
      ],
      [
       "Delete account",
       "Removes the account."
      ],
      [
       "View log",
       "The account's event log."
      ]
     ]
    ],
    [
     "warn",
     "Never delete the super admin account (31231)."
    ]
   ]
  },
  "trash": {
   "title": "Recycle bin",
   "tags": "recycle bin restore permanent delete",
   "blocks": [
    [
     "p",
     "Anything deleted from the program goes to the bin. \"Restore\" brings it back, and \"Delete permanently\" or \"Empty bin\" removes it for good (both need the delete permission)."
    ]
   ]
  },
  "p-login": {
   "title": "Signing in to the portal",
   "tags": "sign in PIN temporary code fingerprint Face ID employee number",
   "blocks": [
    [
     "p",
     "The employee portal works from a phone or a computer. You sign in with your employee number and your password (PIN)."
    ],
    [
     "steps",
     [
      "Enter your employee number.",
      "The first time, enter the temporary code HR gave you; the portal then asks you to choose a personal PIN of 6 to 8 digits and confirm it, and press \"Save PIN and sign in\".",
      "Next times, sign in with the PIN, or with fingerprint/Face ID if you enabled it."
     ]
    ],
    [
     "warn",
     "The PIN is personal; do not share it with anyone. If you forget it, ask HR for a new temporary code."
    ]
   ]
  },
  "p-menu": {
   "title": "Menu and navigation",
   "tags": "menu tabs language Arabic English notifications",
   "blocks": [
    [
     "p",
     "The menu always has the regular employee tabs (Home, My profile, New request, My requests, Payslip, My documents, Calendar, Surveys, Complaints & suggestions, Useful links, Important numbers, Fingerprint/Face ID), and tabs that appear according to your role: Loans, Management requests, My team, Shift schedule, Daily attendance, Team requests, HR approvals."
    ],
    [
     "p",
     "At the top of the page you can change the language between Arabic and English, and see notifications."
    ]
   ]
  },
  "p-dash": {
   "title": "Home page",
   "tags": "home dashboard shortcuts day calendar clock-in",
   "blocks": [
    [
     "p",
     "The start page has a welcome with your name, shortcuts to services, your day, the calendar, and the clock-in/clock-out button from your phone (if enabled for you)."
    ]
   ]
  },
  "p-profile": {
   "title": "My profile",
   "tags": "profile data structure attendance leave balance performance qualifications experience job description assets",
   "blocks": [
    [
     "p",
     "All your data gathered in sections:"
    ],
    [
     "kv",
     [
      [
       "Personal and job data",
       "Your data held by HR."
      ],
      [
       "Structure",
       "Your direct manager and your department's organization structure."
      ],
      [
       "Attendance and leave",
       "The monthly attendance table, annual leave balance (entitled, used, available to request and pending days), compensatory days balance, and leaves and missions."
      ],
      [
       "Performance",
       "Your KPIs and your score, with the actual achieved for each."
      ],
      [
       "Qualifications and documents",
       "Your education data. Your original documents are kept with HR."
      ],
      [
       "Work experience",
       "Your previous experience."
      ],
      [
       "Job description",
       "The published description of your position."
      ],
      [
       "Assets",
       "What is handed to you, and you confirm receiving it."
      ]
     ]
    ],
    [
     "note",
     "Casual leave is deducted from the annual balance: two days at most at a time and 7 days a year."
    ],
    [
     "p",
     "You can change your profile picture with the change picture button."
    ]
   ]
  },
  "p-new": {
   "title": "Submitting a new request",
   "tags": "new request leave mission permission letter missing punch deputy delegation",
   "blocks": [
    [
     "p",
     "From \"New request\" choose the request type, fill in the fields and press \"Send request\"."
    ],
    [
     "kv",
     [
      [
       "Leave",
       "Leave type, from and to, the degree of kinship for a family-related leave, sick documents (optional: images or PDF up to 3 files, each up to 5 MB), your deputy while away, and delegation of authority during the leave."
      ],
      [
       "Mission",
       "The date, the period and the reason."
      ],
      [
       "Permission",
       "The date, permission type and its timing (start of day, end of day, during the day) and number of hours."
      ],
      [
       "Letter",
       "The letter type (employment, experience, salary…) and the addressee (optional)."
      ],
      [
       "Missing punch",
       "The day, the in punch and the out punch."
      ]
     ]
    ],
    [
     "list",
     [
      "Delegation of authority: you choose \"No delegation\" or \"Delegate authority\" and set the approvals scope; the delegation works once the leave is finally approved.",
      "You can edit a request that is still waiting and has no decision; its type stays fixed, or you can cancel the edit."
     ]
    ]
   ]
  },
  "p-mine": {
   "title": "My requests",
   "tags": "my requests follow status withdraw reply decision",
   "blocks": [
    [
     "p",
     "All your requests and the status of each: with the manager, with HR, approved, rejected, or withdrawn. You receive a notification of the decision. A request that has no decision yet can be edited or withdrawn."
    ]
   ]
  },
  "p-salary": {
   "title": "Payslip",
   "tags": "payslip salary month",
   "blocks": [
    [
     "p",
     "You see the month's payslip once HR uploads it. Only you can see your pay."
    ]
   ]
  },
  "p-loan": {
   "title": "Loans",
   "tags": "loans installment loan request",
   "blocks": [
    [
     "p",
     "The Loans tab appears if the service is enabled for you. You submit a loan request and follow its status and installments."
    ]
   ]
  },
  "p-docs": {
   "title": "My documents",
   "tags": "documents your file with HR",
   "blocks": [
    [
     "p",
     "These documents come from your file with HR. If a document is missing or wrong, contact HR."
    ]
   ]
  },
  "p-cal": {
   "title": "Calendar",
   "tags": "calendar leave occasions team",
   "blocks": [
    [
     "p",
     "Your personal calendar, and for managers \"My team calendar\" which shows team leaves."
    ]
   ]
  },
  "p-perf": {
   "title": "My performance and KPIs",
   "tags": "performance KPI achieved score appraisal last update",
   "blocks": [
    [
     "p",
     "In \"My profile → Performance\" you see your result from the performance system and your KPIs: the KPI, weight, target and \"Achieved\" (the last reading recorded for you)."
    ],
    [
     "note",
     "The result is updated when HR pushes the portal data, and \"Last update of this data\" appears below it."
    ]
   ]
  },
  "p-sv": {
   "title": "Surveys and tests",
   "tags": "surveys poll test results",
   "blocks": [
    [
     "p",
     "The surveys, polls and tests HR sent you; answer them. Your results are in \"Survey and test results\"."
    ]
   ]
  },
  "p-fb": {
   "title": "Complaints and suggestions",
   "tags": "complaint suggestion anonymous tracking number reply",
   "blocks": [
    [
     "p",
     "From \"Complaint or suggestion\" choose the type and subject and write the details."
    ],
    [
     "list",
     [
      "\"Send anonymously\": no name or code is recorded, and you get a tracking number to see the reply.",
      "\"My correspondence\": follow HR's replies to your complaints."
     ]
    ]
   ]
  },
  "p-links": {
   "title": "Useful links and important numbers",
   "tags": "links Ministry of Labor insurance tax emergency numbers",
   "blocks": [
    [
     "p",
     "\"Useful links\": official links to bodies related to work in Egypt (Ministry of Labor, social insurance, tax, government services, health insurance, investment, and Labor Law 14 of 2025). They open in a new tab."
    ],
    [
     "p",
     "\"Important numbers\": emergency, electricity, gas, water and numbers of interest to workers (government complaints, tax, health insurance, consumer protection, health). Tap a number to call it directly from your phone."
    ],
    [
     "note",
     "If a link or number does not work tell HR."
    ]
   ]
  },
  "p-bio": {
   "title": "Fingerprint / Face ID and connection settings",
   "tags": "fingerprint face id sign in device enable passkey",
   "blocks": [
    [
     "p",
     "Enable fingerprint (or Face ID) on your phone to sign in with it instead of the PIN, or to use clock-in and clock-out from the phone. The PIN stays working."
    ],
    [
     "list",
     [
      "\"Enable on this device\" and \"Disable on this device\".",
      "Enabling is per device."
     ]
    ]
   ]
  },
  "p-team": {
   "title": "Team requests and approval",
   "tags": "manager approval team requests approve reject",
   "blocks": [
    [
     "p",
     "The \"Team requests\" tab has \"For approval (from my team)\": requests your team submitted that await your decision. Approve or reject; after your approval the request goes to HR."
    ]
   ]
  },
  "p-delegate": {
   "title": "Delegation",
   "tags": "delegation proxy authority approval leave",
   "blocks": [
    [
     "p",
     "From \"Team requests → Delegation → New delegation\": write the code or name of the person who will approve on your behalf, set the type (request approvals or others) and from and to, then \"Save delegation\"."
    ],
    [
     "note",
     "The delegate sees and approves on your behalf only within the scope and period you set."
    ]
   ]
  },
  "p-staff": {
   "title": "My team",
   "tags": "my team message to my team team members",
   "blocks": [
    [
     "p",
     "The list of your direct team. You can open the file of any member (read-only), and send a \"Message to my team\": choose the recipients, write the title and message and press send."
    ]
   ]
  },
  "p-kpis": {
   "title": "Team KPIs and readings",
   "tags": "team KPIs readings results month quarter proxy entry",
   "blocks": [
    [
     "p",
     "In \"Team requests\": \"Team performance KPIs\" (the KPIs, weights and target of each member) and \"Team KPI readings\" (entering results)."
    ],
    [
     "steps",
     [
      "Choose the period (month, quarter or year depending on the KPI frequency).",
      "Enter the reading for each employee in your team on each KPI, and a note if you like.",
      "Press save; each employee sees \"Achieved\" on his side, and HR is sent a notification."
     ]
    ],
    [
     "list",
     [
      "You enter readings for all levels under you in the structure (not only direct reports).",
      "A reading HR entered is locked for you; only HR can change it.",
      "If a manager delegated you with the \"All\" permission you can enter his team's readings on his behalf."
     ]
    ],
    [
     "warn",
     "The period must fall within the KPI effective dates, and the KPI must be active and apply to the employee."
    ]
   ]
  },
  "p-mgrreq": {
   "title": "Management requests",
   "tags": "management request overtime penalty hiring need position",
   "blocks": [
    [
     "p",
     "The \"Management requests\" tab is for managers: \"New request from management\" and choose the type."
    ],
    [
     "kv",
     [
      [
       "Hiring need / position",
       "Department, unit, the required position (or a new position name), grade, position code, the number required, and the reason for the need."
      ],
      [
       "Overtime",
       "The overtime date, from and to, and the assigned employees from your department."
      ],
      [
       "Disciplinary action",
       "The employee, the action type, the incident date, the violation (penalty regulation – Labor Law 14 of 2025), the investigation and its end date, and precautionary suspension."
      ]
     ]
    ],
    [
     "p",
     "You follow \"Management requests status\", and can attach images or PDF up to 3 files."
    ]
   ]
  },
  "p-roster": {
   "title": "Shift schedule and daily attendance",
   "tags": "shift schedule shifts daily attendance team",
   "blocks": [
    [
     "p",
     "\"My shift schedule\" and \"My team's monthly shift schedule\", and the \"Daily attendance\" tab to follow your team's attendance."
    ]
   ]
  },
  "p-hrappr": {
   "title": "HR approvals in the portal",
   "tags": "HR approvals final decision login as employee",
   "blocks": [
    [
     "p",
     "The requests the manager approved and that await the final decision. You see only those you have permission for."
    ],
    [
     "kv",
     [
      [
       "Login as employee",
       "For the admin only: open any employee's account in a new tab without his PIN to see what he sees or to make a request on his behalf. The session lasts one hour, you cannot change the PIN or devices, and everything you do is logged under your name."
      ]
     ]
    ],
    [
     "warn",
     "Use \"Login as employee\" only for support or follow-up purposes."
    ]
   ]
  },
  "p-perm": {
   "title": "Approval permissions",
   "tags": "approval permissions request types departments classification",
   "blocks": [
    [
     "p",
     "For the admin only: choose who approves HR requests, and on which request types, departments and employee classification (Local / Expat), then \"Save permission\". \"Clear\" removes the permission."
    ]
   ]
  }
 }
};
