// Configuration Firebase — Le défi des 50 lacs
// Ces clés sont publiques par conception (config d'app cliente Firebase),
// la sécurité réelle est assurée par les règles de la Realtime Database.

const firebaseConfig = {
  apiKey: "AIzaSyBxsDJGiG8J-ISwYI0GSdpnWmS9q9hj54U",
  authDomain: "encantats-50-lacs.firebaseapp.com",
  databaseURL: "https://encantats-50-lacs-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "encantats-50-lacs",
  storageBucket: "encantats-50-lacs.firebasestorage.app",
  messagingSenderId: "208166130235",
  appId: "1:208166130235:web:b42f8bf8a25d09eb46c21e"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.database();
