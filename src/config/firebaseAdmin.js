import admin from "firebase-admin";

import env from "./env.js";

const firebaseApp =
  admin.apps.length > 0
    ? admin.app()
    : admin.initializeApp({
        credential: admin.credential.cert({
          projectId: env.firebase.projectId,
          clientEmail: env.firebase.clientEmail,
          privateKey: env.firebase.privateKey,
        }),
        projectId: env.firebase.projectId,
      });

const auth = admin.auth(firebaseApp);
const db = admin.firestore(firebaseApp);

export { auth, db };
