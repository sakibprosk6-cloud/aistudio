# Firebase Cloud Functions: Automated Welcome Email Notification System

This directory contains the Firebase Cloud Functions to automatically send welcome emails to users immediately after they sign up with their Gmail address.

## Triggers

1. **`sendWelcomeEmailOnAuth`**:
   - Triggers automatically when a new user account is created via Firebase Authentication (`functions.auth.user().onCreate`).
   - Extracts the user's registered Gmail address and display name.
   - Formats a personalized welcome email in Bengali and English.
   - Sends the email directly to the user's inbox using Gmail SMTP / Nodemailer.

2. **`sendWelcomeEmailOnFirestoreUser`**:
   - Triggers when a new document is written to Firestore `/registered_users/{uid}` (`functions.firestore.document('registered_users/{uid}').onCreate`).
   - Provides a resilient secondary trigger if the user profile is written to Firestore.

## Configuration & Deployment

### 1. Configure Gmail Credentials
Set your sender Gmail and 16-character Google App Password:
```bash
firebase functions:config:set gmail.email="your-email@gmail.com" gmail.password="xxxx xxxx xxxx xxxx"
```
Or set environment variables in Google Cloud Console / Firebase Console:
- `GMAIL_USER`: Sender Gmail address
- `GMAIL_APP_PASSWORD`: 16-character Google App Password

### 2. Deploy Functions
```bash
firebase deploy --only functions
```

Note: The main application server (`server.ts`) also includes a built-in automated welcome email sender that triggers live on `/api/auth/firebase-session` whenever any user registers in real time.
