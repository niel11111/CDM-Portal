import firebase_admin
from firebase_admin import credentials, auth
firebase_admin.initialize_app(credentials.Certificate("secrets/serviceAccountKey.json"))
user = auth.get_user_by_email("admin@test.com")
auth.set_custom_user_claims(user.uid, {"role": "admin"})
print("done")