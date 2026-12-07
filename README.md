# CDM Portal API (FastAPI + Firestore + Gemini)

## Setup
```bash
python -m venv .venv
.venv\Scripts\activate          # Windows   (Mac/Linux: source .venv/bin/activate)
pip install -r requirements.txt
copy .env.example .env          # then fill in the values
```
1. Firebase Console > Project settings > Service accounts > **Generate new private key**.
   Save it as `secrets/serviceAccountKey.json` (this folder is git-ignored).
2. Firebase Console > Build > **Firestore Database** > create database.
3. Firebase Console > Build > **Authentication** > enable Email/Password and add 2 test users.
4. Get a Gemini key at https://aistudio.google.com/apikey and put it in `.env`.

## Run
```bash
uvicorn app.main:app --reload
```
Swagger docs: http://127.0.0.1:8000/docs

## Make an admin user
Run once (with the venv active), replacing the email:
```bash
python -c "import firebase_admin;from firebase_admin import credentials,auth;firebase_admin.initialize_app(credentials.Certificate('secrets/serviceAccountKey.json'));u=auth.get_user_by_email('admin@example.com');auth.set_custom_user_claims(u.uid,{'role':'admin'})"
```
The user must sign in again to get a token that contains the claim.

## Get a Bearer token for Postman
POST `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=<FIREBASE_WEB_API_KEY>`
```json
{"email":"admin@example.com","password":"...","returnSecureToken":true}
```
Copy `idToken` and use it as **Authorization > Bearer Token**.
(Web API key: Firebase Console > Project settings > General.)

## Endpoints
| Method | Path | Access |
|---|---|---|
| POST | /announcements | admin |
| GET | /announcements, /announcements/{id} | any signed-in user |
| PATCH | /announcements/{id} | admin |
| DELETE | /announcements/{id} | admin |
| POST | /announcements/{id}/summary | any signed-in user (Gemini) |
| GET | /health | public |

## Demo checklist (matches the rubric)
1. Start server with no errors.  2. Show `/docs`.  3. POST, GET, PATCH, DELETE in Postman.
4. Show the change in the Firestore Console.  5. Call a route with no token / a bad token -> **401**.
6. Call `/summary` (Gemini).  7. Show the JSON logs in the terminal.  8. Show `.env` is in `.gitignore`.
