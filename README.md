# TindahanPro updated project

## Files
- `index.html` + `app.js`: main store/POS application, dashboard approval queue, updated analytics, signup requests and login tracking.
- `approval.html` + `approval.js` + `approval.css`: standalone approval center.
- `adminManagement.html`: Admin account management.
- `cashierManagement.html`: Cashier account management.
- `activityLogs.html`: activity history.
- `permissions.html`: per-account role permissions.
- `securityAlerts.html`: suspicious-login alerts.
- `admin-management.js` + `management-pages.js`: shared account/security management logic.
- `style.css`: existing app styles.

## How it works
1. Keep all files in the same folder.
2. Open `index.html`.
3. The first account created becomes the Owner.
4. Later public sign-ups are saved as pending Cashier requests and do not get store access until an Owner/Admin approves them.
5. Approve or deny requests from the main dashboard, or open `approval.html`.
6. The dashboard links to the five management pages. They require an active Owner/Admin/Manager session in the same browser.

## Important limitation
This project uses browser `localStorage` and `sessionStorage`. Data and sessions are local to the browser/device and are not a secure multi-device production account system. Passwords remain compatible with the existing app's local password field. For real deployment, move authentication, password hashing, role enforcement and audit storage to a server/database.
