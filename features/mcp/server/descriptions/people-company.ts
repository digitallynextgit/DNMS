import type { DescriptionMap } from "./types"

// Filled in by the endpoint-description pass. See ./types.ts for the format.
export const PEOPLE_COMPANY: DescriptionMap = {
  "DELETE /api/announcements/[id]": {
    summary:
      "Permanently delete a company announcement from the noticeboard. Needs announcement:write. id is the announcement id from GET /api/announcements.",
    keywords: ["remove announcement", "delete notice", "noticeboard post"],
    notes: "Irreversible. To hide it without deleting, PATCH it with isPublished: false instead.",
  },
  "DELETE /api/departments/[id]": {
    summary:
      "Deactivate a department (and all its sub-departments), or permanently delete it with ?permanent=true. Needs employee:write. id from GET /api/departments.",
    query:
      "permanent: true = hard delete (only allowed when no employees, job postings or sub-departments reference it); omitted = soft-deactivate",
    keywords: ["remove department", "deactivate department", "close team"],
    notes:
      "Soft delete leaves employees assigned to it. permanent=true cannot be undone. Reactivate a soft-deleted one with PATCH { isActive: true }.",
  },
  "DELETE /api/designations/[id]": {
    summary:
      "Deactivate a designation (job title such as 'Senior Executive'), or permanently delete it with ?permanent=true. Needs employee:write. id from GET /api/designations.",
    query:
      "permanent: true = hard delete (only when no employee has this designation); omitted = soft-deactivate",
    keywords: ["remove designation", "delete job title", "deactivate title"],
    notes:
      "permanent=true cannot be undone. Reactivate a soft-deleted one with PATCH { isActive: true }.",
  },
  "DELETE /api/employees/[id]": {
    summary:
      "Permanently delete an employee record. Needs employee:delete. The employee must already be deactivated (POST /api/employees/[id]/deactivate) and you cannot delete yourself. id is the employee id from GET /api/employees.",
    keywords: ["hard delete employee", "remove employee permanently", "purge employee"],
    notes:
      "IRREVERSIBLE - wipes the person's record. Prefer deactivation; only do this on explicit confirmation.",
  },
  "DELETE /api/employees/[id]/documents/[docId]": {
    summary:
      "Delete a document from an employee profile. Employee Documents require document:delete. Private HR Documents can only be deleted by HR or admins. id = employee id, docId from GET /api/employees/[id]/documents.",
    keywords: ["delete employee document", "remove ID proof", "delete certificate"],
    notes: "Irreversible - the stored file is deleted too.",
  },
  "DELETE /api/employees/[id]/photo": {
    summary:
      "Remove an employee's profile photo or preset avatar, so they show initials again. Anyone can remove their own; removing someone else's needs employee:write. id = employee id (use your own id from whoami for yourself).",
    keywords: ["remove profile picture", "delete avatar", "clear photo"],
    notes: "An uploaded photo file is deleted from storage.",
  },
  "DELETE /api/gallery/albums/[albumId]": {
    summary:
      "Delete a company photo-gallery album together with every photo and video in it. Needs gallery:write. albumId = album id or slug from GET /api/gallery/albums.",
    keywords: ["delete album", "remove event photos", "gallery"],
    notes:
      "Irreversible - all files in the album (and their thumbnails) are deleted from storage. A Google Drive import still filling the album stops with it.",
  },
  "DELETE /api/gallery/drive-import/[importId]": {
    summary:
      "Stop a running Google Drive import into a gallery album. Photos already copied stay in the album; photos not started yet are skipped (one mid-copy may still land). Needs gallery:write. importId from POST /api/gallery/drive-import or latestImport.id in GET /api/gallery/albums/[albumId].",
    keywords: ["stop drive import", "cancel photo import", "stop google drive import"],
    notes:
      "Cannot be resumed - a new import makes a new album. 409 if the import has already finished. Recorded in the audit log. Returns the import's status.",
  },
  "DELETE /api/gallery/photos/[photoId]": {
    summary:
      "Delete one photo or video from the company gallery. Anyone can delete their own uploads; deleting someone else's needs gallery:write. photoId from GET /api/gallery/albums/[albumId].",
    keywords: ["delete photo", "remove gallery picture", "delete video"],
    notes: "Irreversible - the file is deleted from storage.",
  },
  "DELETE /api/job-roles/[id]": {
    summary:
      "Deactivate a job role (a department-specific role like 'SEO Executive'), or permanently delete it with ?permanent=true. Needs employee:write. id from GET /api/job-roles. Not the same as an access role (/api/roles).",
    query:
      "permanent: true = hard delete (only when no employee has this job role); omitted = soft-deactivate",
    keywords: ["remove job role", "deactivate job role", "delete position"],
    notes:
      "permanent=true cannot be undone. Reactivate a soft-deleted one with PATCH { isActive: true }.",
  },
  "DELETE /api/notifications/inbox": {
    summary:
      "Delete your own in-app notifications: one by id, or all of them. Only ever touches the signed-in person's own notifications.",
    query:
      "id: notification id from GET /api/notifications/inbox; OR all: true to delete every notification (one of the two is required)",
    keywords: ["clear notifications", "delete notification", "empty inbox"],
    notes: "Irreversible. all=true wipes the whole inbox - confirm first.",
  },
  "DELETE /api/roles/[id]": {
    summary:
      "Delete a custom access role (a permission set such as 'Team Lead'). Needs role:write. Built-in system roles cannot be deleted, and the role must have no employees assigned. id from GET /api/roles.",
    keywords: ["delete role", "remove access role", "delete permission set"],
    notes: "Irreversible. Unassign everyone first via PUT /api/employees/[id]/roles.",
  },
  "GET /api/analytics": {
    summary:
      "Company-wide numbers (moved here from the dashboard): headcount (total incl. leavers, working now, new this vs last month, by department incl. no department, by status), leave, attendance this month, last month's payroll, open jobs and applicants by stage, active projects, tasks completed, 6-month hiring trend, total documents and the 6 latest joiners (admins left out). Needs analytics:read.",
    keywords: [
      "company analytics",
      "HR metrics",
      "headcount report",
      "executive dashboard",
      "KPIs",
      "company numbers",
    ],
    notes:
      "payroll covers the PREVIOUS month even though payroll.periodLabel shows the current month name. Figures can be up to a minute old.",
  },
  "GET /api/announcements": {
    summary:
      "List company announcements on the noticeboard (highest priority first, then newest), plus category list and stats. Every employee sees published, unexpired ones; holders of announcement:write also see drafts and expired ones.",
    query:
      "category: exact category text (e.g. Information, Holiday Notification, Policy Update, Event, Celebration, IT / System); month: 1-12 and year: YYYY (both needed to filter by publish month); limit: default 100, max 200",
    keywords: ["noticeboard", "company news", "notices", "circulars", "announcements"],
  },
  "GET /api/audit-log": {
    summary:
      "Search the audit trail of who changed what in DNMS (newest first), with the actor's name and the before/after changes. Needs audit:read.",
    query:
      "module: exact module name (e.g. employee, role, document, company, leave); actorId: employee id of the person who acted; action: partial text match (e.g. UPDATE, DEACTIVATE, role:update); dateFrom, dateTo: YYYY-MM-DD (inclusive); page, limit (default 20, max 100)",
    keywords: ["audit trail", "activity log", "who changed", "history of changes", "change log"],
  },
  "GET /api/birthdays": {
    summary:
      "Upcoming colleague birthdays (today first, with 'inDays'), or every birthday in a given year for the birthday calendar. Open to every employee; shows day and month only, never the birth year.",
    query:
      "days: look-ahead window in days (default 30); year: YYYY to instead get all birthdays that year as YYYY-MM-DD dates",
    keywords: [
      "birthdays",
      "whose birthday",
      "birthday calendar",
      "upcoming birthdays",
      "celebrations",
    ],
  },
  "GET /api/dashboard/me": {
    summary:
      "The signed-in person's own dashboard: this month's attendance summary, leave balances, latest payslip (net pay), pending leave/WFH request counts, next holidays, unread notification count, and task workload (due today, overdue, running, hours this week).",
    keywords: ["my dashboard", "my summary", "my overview", "my day", "home page"],
  },
  "GET /api/dashboard/leadership": {
    summary:
      "The leadership home page in one call: today's people (working, away, working from home, not checked in, birthdays, holiday), attendance in vs expected, approvals waiting (leave, WFH, resignations), active projects with overdue tasks and late deliverables, the projects needing a look worst first, goals needing attention, this month's delivery scores (average, best and could-use-support), and joiners, onboarding, serving notice, open jobs and last payroll. Admin, admin_ and Project Controller only.",
    keywords: [
      "admin dashboard",
      "leadership dashboard",
      "company today",
      "who is in today",
      "projects at risk",
      "company overview",
    ],
    notes:
      "Each HR part comes only with its own permission and is missing from the response otherwise: away today, the headcount and leave waiting (leave:approve), WFH today and waiting (wfh:approve), attendance (attendance:write), birthdays and joiners (employee:read), resignations waiting and serving notice (resignation:read), onboarding (onboarding:read), open jobs and applicants (recruitment:read), payroll (payroll:write). So a Project Controller gets the project parts only; today's holiday is there for everyone. 403 for everyone else, HR included - they use GET /api/dashboard/me (and GET /api/analytics for company numbers). Payroll is the previous month's net total. Delivery scores rank only people with 3+ scored items.",
  },
  "GET /api/dashboard/stats": {
    summary:
      "Org-wide HR headcount numbers: people working now, joiners in the last 30 days, headcount by status and by department, total company documents, the caller's OWN unread notification count, and the 5 latest joiners by joining date (admins left out). Needs dashboard:read.",
    keywords: ["HR dashboard", "headcount", "recent joiners", "company stats"],
    notes:
      "For the fuller company picture use GET /api/analytics; the admin home page is GET /api/dashboard/leadership.",
  },
  "GET /api/departments": {
    summary:
      "List departments with their parent (sub-departments), department head, and active employee count. Open to every employee. Use it to get departmentId values.",
    query: "includeInactive: true to include deactivated departments",
    keywords: ["departments", "teams", "department list", "department head", "sub-departments"],
  },
  "GET /api/departments/[id]": {
    summary:
      "One department's details: name, parent department, head (headId), active flag, careers-site settings and counts of employees, job postings and sub-departments. Needs employee:read. id from GET /api/departments.",
    keywords: ["department details", "department head"],
  },
  "GET /api/designations": {
    summary:
      "List designations (job titles in the company hierarchy, e.g. 'Executive', 'Manager') ordered by level 1-13, with employee counts. Open to every employee. Use it to get designationId values.",
    query: "includeInactive: true to include deactivated designations",
    keywords: ["designations", "job titles", "hierarchy levels", "grades", "positions"],
  },
  "GET /api/employees": {
    summary:
      "HR employee directory (Employee and Intern Directory) with full records: contact, department, designation with its level, job role, reporting and dotted manager, status, probation, and live projects - those they run as primary/secondary account manager, teams they are on or manage, services they own. Needs employee:read; others use dnms_search_people, GET /api/employees/org-chart or GET /api/employees/[id]/card.",
    query:
      "search: partial name, work email or employee code; departmentId (includes its sub-departments); designationId; status: ACTIVE|INACTIVE (login enabled / deactivated) or ON_LEAVE|SUSPENDED|RESIGNED|TERMINATED; employmentType: FULL_TIME|PART_TIME|CONTRACT|INTERN (INTERN = the Intern Directory); excludeEmploymentType: same values, leaves that type out (the Employee Directory uses INTERN; ignored when employmentType is sent); page, limit (default 20, max 100)",
    keywords: [
      "employee list",
      "staff directory",
      "find employee",
      "all employees",
      "search staff",
    ],
  },
  "GET /api/employees/[id]": {
    summary:
      "One employee's full HR record: personal and contact details, addresses, emergency contact, department, designation, job role, reporting manager and dotted manager, access roles, probation (incl. any explicit probationEndDate), employment type, direct-report count. Your own record always; anyone else's needs employee:read.",
    keywords: [
      "employee profile",
      "employee details",
      "who is",
      "reporting manager of",
      "HR record",
    ],
    notes:
      "[id] accepts the employee id (UUID) or the profile slug '<employeeCode>-<first>-<last>' (e.g. 8-diwakar-jha). Other /api/employees/[id]/... endpoints need the UUID.",
  },
  "GET /api/employees/[id]/card": {
    summary:
      "A colleague's public card, open to every employee: name, employee code, photo, work email, phone, work location, joining date, birthday (day/month only), department, designation, job role and reporting manager. No personal or salary data.",
    keywords: ["colleague profile", "contact details", "who is", "work email of", "employee card"],
    notes: "[id] accepts the employee id or the profile slug '<employeeCode>-<first>-<last>'.",
  },
  "GET /api/employees/[id]/documents": {
    summary:
      "List documents on an employee profile. The default list is visible to the employee, HR, admins, and users with employee:read. Private HR Documents are available only to HR and admins. id = employee id.",
    query: "scope: hr lists only private HR Documents for this employee.",
    keywords: ["employee documents", "ID proof", "certificates", "my documents", "personal file"],
  },
  "GET /api/employees/[id]/documents/[docId]": {
    summary:
      "Get an employee profile document with a 1-hour download link. Employee Documents are visible to the owner, HR, admins, and users with employee:read. Private HR Documents are visible only to HR and admins. id = employee id, docId from GET /api/employees/[id]/documents.",
    query: "download: 1 to force the link to save the file with its original name",
    keywords: ["download employee document", "view ID proof", "get certificate"],
    notes: "Returns a file - use dnms_download.",
  },
  "GET /api/employees/[id]/photo": {
    summary:
      "An employee's uploaded profile photo (any signed-in employee can view). Returns 404 if they have no uploaded photo (preset avatars are plain public paths in profilePhoto). id = employee id.",
    keywords: ["profile picture", "employee photo", "avatar image"],
    notes: "Returns a file - use dnms_download.",
  },
  "GET /api/employees/[id]/task-access": {
    summary:
      "Whether an employee has 'edit past tasks' access, i.e. the 15-minute task edit window is lifted for tasks they raised, and who granted it when. Needs employee:write. id = employee id.",
    keywords: ["edit past tasks", "task edit window", "15 minute window", "task correction access"],
  },
  "GET /api/employees/check-email": {
    summary:
      "Check whether an email address is free to use for an employee (compared against every work and personal email). Needs employee:write. Returns { available: boolean }.",
    query:
      "email: the address to check (required); excludeId: employee id to ignore (the person being edited)",
    keywords: ["email available", "duplicate email", "email already used"],
  },
  "GET /api/employees/codes": {
    summary:
      "Every employee code (employeeNo) with name and id, sorted by code, so you can see which codes are taken and pick the next free one. Needs employee:write.",
    keywords: ["employee codes", "employee numbers", "next employee code", "employee ID numbers"],
  },
  "GET /api/employees/org-chart": {
    summary:
      "The company org chart: all active employees nested under their reporting manager (top-level people first), each with designation, department, access role and children. Open to every employee.",
    keywords: [
      "org chart",
      "organisation chart",
      "reporting structure",
      "hierarchy",
      "who reports to whom",
      "team tree",
    ],
    notes: "Can be large; use it to find someone's manager chain or direct reports.",
  },
  "GET /api/gallery/albums": {
    summary:
      "List company photo-gallery albums (events, celebrations) with photo/video counts, cover photo and overall stats. Open to every employee.",
    query: "search: partial album title",
    keywords: ["photo gallery", "event photos", "albums", "company pictures"],
  },
  "GET /api/gallery/albums/[albumId]": {
    summary:
      "One gallery album with all its photos and videos (id, caption, file name, type, size, uploader). Open to every employee. albumId = album id or slug from GET /api/gallery/albums.",
    keywords: ["album photos", "event pictures", "view album"],
    notes:
      "To open or download a photo, use GET /api/gallery/photos/[photoId]/file with dnms_download. latestImport: the album's Google Drive import (id, status, folder name, total, imported, skipped, failed counts) while it runs and for 7 days after it ends, else null; the failed file names are in GET /api/gallery/drive-import/[importId] (gallery:write).",
  },
  "GET /api/gallery/drive-import": {
    summary:
      "Whether the photo gallery's 'Import from Google Drive' is offered for this company, and which Google account a Drive folder must be shared with before it can be imported. Needs gallery:write. Returns { available, connected, connectedEmail, message }.",
    keywords: [
      "google drive import",
      "drive account",
      "share folder with",
      "import photos from drive",
    ],
    notes:
      "available=false: this company has no Drive import. connected=false (message says why): Google Drive is not connected or must be reconnected by an admin in Admin > Integrations.",
  },
  "GET /api/gallery/drive-import/[importId]": {
    summary:
      "Progress of one Google Drive import into a gallery album: status (QUEUED, RUNNING, DONE, FAILED, CANCELLED), folder name, photos queued (total), imported, skipped, failed and remaining, files left out at the start (unsupported), whether the folder was cut short (truncated), any error, timestamps, and up to 200 files that didn't come in with the reason, failed first. Needs gallery:write.",
    keywords: ["drive import progress", "import status", "photos not imported", "failed photos"],
    notes:
      "importId from POST /api/gallery/drive-import or latestImport.id in GET /api/gallery/albums/[albumId]. The album page checks it every few seconds while the import runs.",
  },
  "GET /api/gallery/photos/[photoId]/file": {
    summary:
      "The actual image or video file for a gallery photo. Open to every employee. photoId from GET /api/gallery/albums/[albumId].",
    query: "variant: thumb for a small preview; download: 1 to save with the original file name",
    keywords: ["download photo", "view gallery image", "get video"],
    notes: "Returns a file - use dnms_download.",
  },
  "GET /api/job-roles": {
    summary:
      "List job roles: department-specific roles like 'SEO Executive' or 'Video Editor', each with its department and employee count. Open to every employee. Different from access roles (/api/roles) and designations.",
    query:
      "departmentId: only that department's job roles; includeInactive: true to include deactivated ones",
    keywords: ["job roles", "positions", "role in department", "functional roles"],
  },
  "GET /api/notifications/inbox": {
    summary:
      "The signed-in person's own in-app notifications (bell icon), newest first, with read/unread state and a link to the related page.",
    query:
      "unread: true for unread only; page, limit (default 20, max 100). unread=true together with limit=1 returns just { unreadCount }",
    keywords: ["my notifications", "alerts", "unread notifications", "inbox", "bell"],
  },
  "GET /api/notifications/task-reminders": {
    summary:
      "The signed-in person's own task-reminder settings: the 'task time almost up' alerts sent while a task is in progress and nearing its estimated hours. Returns defaults (on, 15 min before, 1 reminder) if never saved.",
    keywords: ["task reminders", "reminder settings", "time almost up alert"],
  },
  "GET /api/notifications/templates": {
    summary:
      "List the stored HR email templates (slug, name, subject, HTML/text body, merge fields, active flag, trigger event). Needs email_template:read.",
    keywords: ["email templates", "mail templates", "notification templates"],
  },
  "GET /api/people/options": {
    summary:
      "Active colleagues for people pickers (project, client, campaign, lead and monitoring owners), A to Z: id, first and last name, employee code, designation title and photo only - no contact, pay or HR details. Needs any one of employee:read, project:write, project:view_all or client:write, so it works without the HR directory (GET /api/employees).",
    query:
      "search: name or employee code - every word must match a first name, last name or code (e.g. 'sachin ku'); limit: 1-500 (default 20)",
    keywords: ["people picker", "pick colleague", "staff list", "assign owner", "colleague id"],
    notes: "Deactivated people are never listed. 403 for anyone holding none of the four.",
  },
  "GET /api/permissions": {
    summary:
      "Every permission that can be put in an access role, grouped by module. Each has an id (needed for role permissionIds), a scope like 'leave:approve' or 'employee:read', module, action and description. Needs role:read.",
    keywords: ["permissions list", "access rights", "permission scopes", "what can a role do"],
  },
  "GET /api/profile": {
    summary:
      "The signed-in person's own profile basics: employee code, name, work email, phone, current address, date of birth, photo, emergency contact, department, designation, status, joining date, and whether a Gmail App Password is saved.",
    keywords: ["my profile", "my details", "my info", "about me"],
  },
  "GET /api/roles": {
    summary:
      "List access roles (permission sets that control what someone can do in DNMS, e.g. Employee, Manager, HR Manager, Admin) with permission and member counts. Needs role:read. Use it to get roleIds. Not job titles - see /api/designations and /api/job-roles.",
    keywords: [
      "access roles",
      "user roles",
      "permission roles",
      "who can do what",
      "security roles",
    ],
  },
  "GET /api/roles/[id]": {
    summary:
      "One access role with its full list of permissions and how many employees hold it. Needs role:read. id from GET /api/roles.",
    keywords: ["role permissions", "what can this role do", "role details"],
  },
  "PATCH /api/announcements/[id]": {
    summary:
      "Edit a noticeboard announcement (text, category, priority, publish/unpublish, expiry). Needs announcement:write. id from GET /api/announcements.",
    body: "{ title: string 3-200 (required), body: string 3-20000 (required), category: string (required), priority?: LOW|NORMAL|HIGH, isPublished?: boolean, expiresAt?: YYYY-MM-DD or '' for none, notify?: boolean (default true: everyone is notified of the edit; false = quiet edit, e.g. a typo fix) }",
    keywords: ["edit announcement", "unpublish notice", "update noticeboard post"],
    notes:
      "This is a FULL replace: always resend title, body and category, plus the current priority, isPublished and expiresAt - omitted ones reset to NORMAL, published, and no expiry. SIDE EFFECT: publishing a draft notifies every active employee (in-app + push); editing a published one does too unless notify: false.",
  },
  "PATCH /api/departments/[id]": {
    summary:
      "Rename a department, move it under another department, set its department head, or (de)activate it. Needs employee:write. id from GET /api/departments.",
    body: "{ name?: string, parentId?: department id or null for top level, headId?: employee id of the department head or null to clear, isActive?: boolean, careersTone?: red|teal|null (careers-site colour), careersJobsLabel?: string|null (careers-site label) }",
    keywords: ["rename department", "department head", "move department", "reactivate department"],
    notes:
      "isActive:false also deactivates every sub-department; isActive:true reactivates its parent departments.",
  },
  "PATCH /api/designations/[id]": {
    summary:
      "Rename a designation (job title), change its hierarchy level, or (de)activate it. Needs employee:write. id from GET /api/designations.",
    body: "{ title?: string (unique), level?: integer 1-13, isActive?: boolean }",
    keywords: ["rename designation", "edit job title", "change level"],
  },
  "PATCH /api/employees/[id]": {
    summary:
      "HR edit of an employee record: name, employee code, emails, phone, personal details, department, designation, job role, reporting manager, dotted manager, employment type, joining date, probation (incl. an explicit end date / extension), addresses, emergency contact. Needs employee:write. id = employee id. Send only the fields to change.",
    body: "{ firstName?, lastName?, employeeNo?: unique code, email?: work email (also their login), personalEmail?, phone?, personalPhone?, dateOfBirth?: YYYY-MM-DD, gender?: MALE|FEMALE|OTHER|PREFER_NOT_TO_SAY, nationality?, bloodGroup?, departmentId?, designationId?, jobRoleId?: id or '' to clear, managerId?: reporting manager's employee id, dottedManagerId?: dotted manager's employee id or '' to clear, employmentType?: FULL_TIME|PART_TIME|CONTRACT|INTERN (INTERN moves them to the Intern Directory), dateOfJoining?: YYYY-MM-DD, probationEndDate?: YYYY-MM-DD explicit probation end, e.g. an extension (wins over joining date + probationMonths; '' clears it), onProbation?: boolean, probationMonths?: 0-6, workLocation?, deviceId?: biometric code, gmailAppPassword?: 16 chars (blank keeps the saved one), currentAddress?/permanentAddress?: { line1, line2, city, state, zip, country }, emergencyContact?: { name, relation, phone } }",
    keywords: [
      "change reporting manager",
      "transfer department",
      "update designation",
      "edit employee",
      "confirm probation",
      "promote",
      "dotted manager",
      "extend probation",
    ],
    notes:
      "Omitted fields are left unchanged. status, resignationDate, lastWorkingDate, roleId, password and mustChangePassword are accepted but ignored (use deactivate/bulk-terminate and PUT /api/employees/[id]/roles). The dotted manager shares every manager power (approvals, reviews, alerts); it must be neither the employee nor the reporting manager, and making the dotted manager the reporting manager clears the dotted slot. Department/designation/reporting manager can be changed but not cleared. Probation applies only while onProbation is true; onProbation:false confirms it and recalculates leave. The employee gets an in-app notification.",
  },
  "PATCH /api/employees/[id]/task-access": {
    summary:
      "Grant or revoke an employee's 'edit past tasks' access, lifting the 15-minute edit window on tasks they raised so they can correct earlier days. Needs employee:write; you cannot change your own. id = employee id.",
    body: "{ enabled: boolean (required) }",
    keywords: ["allow editing old tasks", "lift task edit window", "past task access"],
    notes: "The employee is notified in-app. Recorded in the audit log.",
  },
  "PATCH /api/job-roles/[id]": {
    summary:
      "Rename a job role, move it to another department, or (de)activate it. Needs employee:write. id from GET /api/job-roles.",
    body: "{ name?: string, departmentId?: department id, isActive?: boolean }",
    keywords: ["rename job role", "edit job role", "reactivate job role"],
  },
  "PATCH /api/notifications/inbox": {
    summary:
      "Mark your own in-app notifications as read: specific ones by id, or all at once. Only touches the signed-in person's notifications.",
    body: "{ ids?: string[] (notification ids from GET /api/notifications/inbox), all?: true } - one of the two is required",
    keywords: ["mark as read", "mark all read", "clear unread", "dismiss notifications"],
  },
  "PATCH /api/notifications/task-reminders": {
    summary:
      "Save the signed-in person's own task-reminder settings for 'task time almost up' alerts on in-progress tasks.",
    body: "{ enabled: boolean, leadMinutes: integer 1-480 (minutes before the estimate runs out), reminderCount: integer 1-10, repeatEveryMinutes: integer 1-120 } - ALL four required",
    keywords: ["turn off task reminders", "change reminder time", "task alert settings"],
  },
  "PATCH /api/notifications/templates": {
    summary:
      "Edit a stored HR email template's name, subject, body, merge fields, trigger or active flag. Needs email_template:write.",
    body: "{ id: template id from GET /api/notifications/templates (required), slug?: lowercase-hyphenated, name?, subject?, bodyHtml?, bodyText?, mergeFields?: string[], isActive?: boolean, trigger?: string }",
    keywords: ["edit email template", "change email wording", "update mail template"],
    notes:
      "Always resend the current mergeFields and isActive - when omitted they reset to [] and true.",
  },
  "GET /api/profile/telegram": {
    summary:
      "Whether the asking user's Telegram is linked to DNMS as a notification channel, and the bot's name.",
    keywords: ["telegram", "telegram linked", "notification channel"],
  },
  "POST /api/profile/telegram": {
    summary:
      "Start linking the asking user's Telegram: returns a t.me link to open; pressing Start in Telegram completes it. Takes no body.",
    keywords: ["link telegram", "connect telegram"],
  },
  "DELETE /api/profile/telegram": {
    summary: "Unlink the asking user's Telegram; DNMS stops messaging them there.",
    keywords: ["unlink telegram", "stop telegram"],
  },
  "PATCH /api/profile": {
    summary:
      "Update the signed-in person's own self-service details: phone, current address, emergency contact or Gmail App Password. Everything else (name, department, manager) is HR's job via PATCH /api/employees/[id].",
    body: "{ phone?: string, currentAddress?: { line1, line2, city, state, zip, country }, emergencyContact?: { name, relation, phone }, gmailAppPassword?: 16-char Google App Password or '' to remove }",
    keywords: ["update my phone", "change my address", "my emergency contact", "edit my profile"],
    notes:
      "The sign-in password (currentPassword/newPassword) cannot be changed through the AI connector - it refuses those fields; the person does it in DNMS. The Gmail App Password is a credential - only set it when the person explicitly asks and supplies it.",
  },
  "PATCH /api/roles/[id]": {
    summary:
      "Edit an access role: its display name, description, internal name (custom roles only) or its permissions. Needs role:write. id from GET /api/roles.",
    body: "{ displayName?: string, description?: string, name?: slug (custom roles only), permissionIds?: string[] of permission ids from GET /api/permissions }",
    keywords: ["change role permissions", "give role access", "edit access role"],
    notes:
      "permissionIds REPLACES the role's entire permission set - read the current list first with GET /api/roles/[id] and send the full new list. Affects everyone holding the role (they must sign in again).",
  },
  "POST /api/announcements": {
    summary:
      "Post a new company announcement on the noticeboard for all employees. Needs announcement:write.",
    body: "{ title: string 3-200 (required), body: string 3-20000 (required), category: string (required; e.g. Information, Holiday Notification, Policy Update, Event, Celebration, IT / System), priority?: LOW|NORMAL|HIGH (default NORMAL), isPublished?: boolean (default true; false = draft), expiresAt?: YYYY-MM-DD }",
    keywords: ["post announcement", "publish notice", "company announcement", "noticeboard"],
    notes:
      "Visible to every employee immediately when published. SIDE EFFECT: a published post sends every active employee but the author an in-app notification and push (no email). Drafts send nothing.",
  },
  "POST /api/birthdays/wish": {
    summary:
      "Send a colleague a birthday wish, delivered as an in-app 'Happy Birthday!' notification from you. Any employee can do this; not to yourself. employeeId from GET /api/birthdays.",
    body: "{ employeeId: string (required) }",
    keywords: ["wish happy birthday", "birthday wishes", "send birthday greeting"],
    notes:
      "Sends a fixed message (no custom text). It does not check that today is their birthday.",
  },
  "POST /api/departments": {
    summary:
      "Create a new department, optionally as a sub-department of another. Needs employee:write.",
    body: "{ name: string (required, unique), parentId?: parent department id }",
    keywords: ["add department", "new team", "create sub-department"],
  },
  "POST /api/designations": {
    summary: "Create a new designation (job title in the hierarchy). Needs employee:write.",
    body: "{ title: string (required, unique), level: integer 1-13 (required; 1 = top of the hierarchy) }",
    keywords: ["add designation", "new job title", "create position"],
  },
  "POST /api/employees": {
    summary:
      "Add (onboard) a new employee. Needs employee:write. Creates their login, assigns an access role, seeds leave balances, starts the onboarding checklist, the 15-day joinee scorecard and the weekly review that follows it.",
    body: "{ firstName, lastName, email: work email - all required; employeeNo?: code (auto EMP-YYYY-#### if blank), personalEmail?, phone?, personalPhone?, dateOfBirth?: YYYY-MM-DD, gender?: MALE|FEMALE|OTHER|PREFER_NOT_TO_SAY, nationality?, bloodGroup?, departmentId?, designationId?, jobRoleId?, managerId?: reporting manager id, dottedManagerId?: dotted manager id - same powers as the reporting manager (approvals, reviews, alerts), must differ from it, roleId?: access role id (default 'employee'), employmentType?: FULL_TIME|PART_TIME|CONTRACT|INTERN (default FULL_TIME; INTERN = Intern Directory), dateOfJoining?: YYYY-MM-DD, probationEndDate?: YYYY-MM-DD explicit probation end (else joining date + probationMonths), onProbation?: boolean (default true), probationMonths?: 0-6 (default 6), deviceId?: biometric code, workLocation?, currentAddress?/permanentAddress?: { line1, line2, city, state, zip, country }, emergencyContact?: { name, relation, phone }, mustChangePassword?: boolean }",
    keywords: ["add employee", "onboard new hire", "create employee", "new joiner", "add intern"],
    notes:
      "Never send password - the AI connector refuses it; leave it out and a password is generated. Emails a welcome message WITH the login password to the work and personal emails, and notifies HR/admins. Fails with 402 if the plan's headcount limit is reached. status/resignationDate/lastWorkingDate are ignored.",
  },
  "POST /api/employees/[id]/activate": {
    summary:
      "Reactivate a deactivated or terminated employee: restores their login and sets status back to ACTIVE. Needs employee:write. id = employee id (find with GET /api/employees?status=INACTIVE).",
    keywords: ["reactivate employee", "restore access", "rehire", "enable login"],
    notes: "Project team seats removed at deactivation are not restored.",
  },
  "POST /api/employees/[id]/deactivate": {
    summary:
      "Deactivate an employee (a leaver): blocks their login, removes them from all project teams and service ownership, clears them as manager of teams, and revokes project Drive access. Needs employee:delete; not yourself. id = employee id.",
    keywords: [
      "deactivate employee",
      "disable login",
      "offboard",
      "employee left",
      "revoke access",
    ],
    notes:
      "Reversible with POST /api/employees/[id]/activate, but team seats are not restored. Status is unchanged (use the exit process or bulk-terminate to mark them TERMINATED).",
  },
  "POST /api/employees/[id]/documents": {
    summary:
      "Upload a document to an employee profile. Employees can upload to their own file. HR, admins, and users with document:write can upload Employee Documents for other employees. Only HR and admins can upload private HR Documents. Multipart form: file, title, category, expiresAt, hrOnly (1 for a private HR Document).",
    keywords: ["upload employee document", "add ID proof", "upload certificate"],
    notes: "File upload - not possible through the AI connector.",
  },
  "POST /api/employees/[id]/photo": {
    summary:
      "Upload a new profile photo (JPG, PNG, WEBP or GIF, max 5 MB) for yourself, or for anyone with employee:write. Multipart form field 'file'.",
    keywords: ["upload profile picture", "change photo"],
    notes:
      "File upload - not possible through the AI connector. To pick a preset avatar instead, use PUT /api/employees/[id]/photo.",
  },
  "POST /api/employees/bulk-terminate": {
    summary:
      "Mark several employees as TERMINATED at once: sets status TERMINATED, last working date today, and blocks their login. Needs employee:delete; your own id is skipped.",
    body: "{ ids: string[] of employee ids (required) }",
    keywords: ["terminate employees", "bulk terminate", "fire", "mass offboarding"],
    notes:
      "Destructive - confirm every name first. Unlike deactivate it does not remove project team seats. Undo per person with POST /api/employees/[id]/activate.",
  },
  "POST /api/gallery/albums": {
    summary: "Create a new photo-gallery album for a company event. Any employee can create one.",
    body: "{ title: string 2-150 (required), description?: string up to 1000, eventDate?: YYYY-MM-DD }",
    keywords: ["new album", "create event album", "photo gallery"],
    notes: "Adding photos to it is a file upload, which the AI connector cannot do.",
  },
  "POST /api/gallery/albums/[albumId]/photos": {
    summary:
      "Upload photos (up to 15 MB each) or videos (MP4/WEBM/MOV, up to 200 MB) into a gallery album. Any employee. Multipart form field 'files' (multiple).",
    keywords: ["upload photos", "add pictures to album", "upload event video"],
    notes: "File upload - not possible through the AI connector.",
  },
  "POST /api/gallery/drive-import": {
    summary:
      "Import photos from a Google Drive folder into a NEW photo-gallery album. Creates the album at once (named after the folder unless a title is given) and copies the folder's JPG, PNG, WEBP and GIF photos (up to 25 MB each, at most 2000) into DNMS storage in the background. Needs gallery:write. Check the folder first with POST /api/gallery/drive-import/preview.",
    body: "{ url: Google Drive folder link (required); title?: album title, max 150 (blank = the folder's name); description?: max 1000; eventDate?: YYYY-MM-DD; includeSubfolders?: boolean (default false; also takes photos in subfolders, up to 5 levels deep) }",
    keywords: [
      "import from google drive",
      "drive folder to album",
      "copy photos from drive",
      "bulk photo import",
      "gallery import",
    ],
    notes:
      "Returns { albumId, slug, importId, total }. Every employee sees the new album straight away while it fills over the next minutes; follow it with GET /api/gallery/drive-import/[importId]. Always makes a new album (no import into an existing one). Videos, HEIC and RAW files are left out. 422 = not a folder link, or no importable photos; 404 = DNMS can't open the folder - share it with the account from GET /api/gallery/drive-import. Recorded in the audit log.",
  },
  "POST /api/gallery/drive-import/preview": {
    summary:
      "'Check folder' for a Google Drive import into the photo gallery: reads the pasted folder link and returns the folder's name, how many photos an import would copy (JPG, PNG, WEBP, GIF up to 25 MB), how many files it would leave out (HEIC, RAW, videos and other files, or photos over 25 MB) and how many subfolders it has. Needs gallery:write. Read-only - creates nothing.",
    body: "{ url: Google Drive folder link (required); includeSubfolders?: boolean (default false; count photos in subfolders too, up to 5 levels deep) }",
    keywords: ["check drive folder", "preview drive import", "how many photos in folder"],
    notes:
      "Returns { folderId, folderName, imageCount, skippedCount, tooLargeCount, subfolderCount, includeSubfolders, truncated (the folder holds more than one import takes, e.g. over 2000 photos or folders deeper than 5 levels), connectedEmail }. 422 = not a Drive folder link; 404 = DNMS can't open it - share it with connectedEmail (Viewer) or set it to 'Anyone with the link'; 403 = a folder in DNMS's own project file storage, or Drive import not offered for this company; 400 = Google Drive not connected. A large folder tree can take a while.",
  },
  "POST /api/job-roles": {
    summary:
      "Create a new job role inside a department (e.g. 'Performance Marketer' in Marketing). Needs employee:write.",
    body: "{ name: string (required, unique within the department), departmentId: department id (required) }",
    keywords: ["add job role", "new position", "create role in department"],
  },
  "POST /api/message-polls/[pollId]/vote": {
    summary:
      "Vote in a poll posted in a chat conversation or a project message thread. You must be in that chat or have access to that project. pollId and optionId come from the poll on the message.",
    body: "{ optionId: string (required) }",
    keywords: ["vote in poll", "answer poll", "poll response"],
    notes:
      "Voting for an option you already chose REMOVES your vote. Single-choice polls replace your earlier choice. Closed polls return 409.",
  },
  "POST /api/notifications/templates": {
    summary: "Create a new stored HR email template. Needs email_template:write.",
    body: "{ slug: lowercase letters/numbers/hyphens, unique (required), name (required), subject (required), bodyHtml (required), bodyText?, mergeFields?: string[] (placeholders written as {{name}}), isActive?: boolean (default true), trigger?: event name e.g. employee.created }",
    keywords: ["new email template", "create mail template"],
    notes: "Saving a template does not send any email.",
  },
  "POST /api/roles": {
    summary: "Create a new custom access role (a named set of permissions). Needs role:write.",
    body: "{ name: string (required; stored lowercase with underscores, must be unique), displayName: string (required), description?: string, permissionIds?: string[] of permission ids from GET /api/permissions }",
    keywords: ["create role", "new access role", "custom permission set"],
    notes: "Assign it to people with PUT /api/employees/[id]/roles.",
  },
  "PUT /api/employees/[id]/photo": {
    summary:
      "Set an employee's profile picture to one of the built-in preset avatars. Yourself, or anyone with employee:write. id = employee id.",
    body: "{ avatarId: 'av-<group>-NN' (required), group one of web, design, content, video, social, hr, lead and NN 01-06, e.g. av-design-03 }",
    keywords: ["choose avatar", "preset avatar", "change profile picture"],
    notes: "Replaces and deletes any uploaded photo.",
  },
  "PUT /api/employees/[id]/roles": {
    summary:
      "Set which access roles an employee holds (what they can do in DNMS, e.g. make someone an HR Manager or Admin). Needs role:write. id = employee id; role ids from GET /api/roles.",
    body: "{ roleIds: string[] (required) - the COMPLETE new set of role ids; [] removes all }",
    keywords: ["assign role", "make admin", "give HR access", "change permissions", "remove role"],
    notes:
      "REPLACES all the employee's roles - include the ones they keep. The employee (who must sign out and back in) and other admins are notified. The hidden admin role cannot be granted or removed here.",
  },
}
