import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, collection, addDoc, getDocs, query, orderBy, doc, getDoc, setDoc, deleteDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDLt2VNPjnC6kmmS9txFm3VApgO4aJetT8",
  authDomain: "grayson-ram-battalion.firebaseapp.com",
  projectId: "grayson-ram-battalion",
  storageBucket: "grayson-ram-battalion.firebasestorage.app",
  messagingSenderId: "1010180198914",
  appId: "1:1010180198914:web:dc0febba654d71b2440d1b",
  measurementId: "G-8DH7FTWG32"
};

const configured = !Object.values(firebaseConfig).some(v => String(v).startsWith("YOUR_"));
let auth, db, currentUser = null, currentRole = "viewer";

function getCurrentPageKey() {
  const params = new URLSearchParams(location.search);
  if (params.get("page")) return params.get("page");
  if (location.hash && location.hash.startsWith("#page=")) return location.hash.slice(6);
  return location.pathname.split("/").pop();
}

function isSafeHttpUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

if (configured) {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);

  onAuthStateChanged(auth, async user => {
    currentUser = user;
    currentRole = "viewer";
    if (user) {
      const profileRef = doc(db, "users", user.uid);
      const snap = await getDoc(profileRef);
      if (snap.exists()) {
        currentRole = snap.data().role || "viewer";
      } else {
        await setDoc(profileRef, { email: user.email || "", role: "viewer", createdAt: serverTimestamp() });
        currentRole = "viewer";
      }
    }
    const tools = document.getElementById("adminTools");
    if (tools) tools.classList.toggle("hidden", !(user && ["admin", "cadre", "s5"].includes(currentRole)));

    const roleTools = document.getElementById("roleTools");
    if (roleTools) roleTools.classList.toggle("hidden", !(user && currentRole === "admin"));

    const status = document.getElementById("authStatus");
    if (status) status.textContent = user ? `Signed in as ${user.email} (${currentRole})` : "Not signed in.";

    loadPosts();
  });

  loadPosts();
} else {
  const p = document.getElementById("posts");
  if (p) p.innerHTML = '<div class="card p-6 md:col-span-2"><b>Blog publishing is not connected yet.</b><p class="text-sm mt-2">Complete the Firebase setup in ADMIN-SETUP.md to enable secure staff sign-in, post creation, uploads, and role permissions. This page intentionally does not use a fake browser-only password gate.</p></div>';
}

window.signIn = async () => {
  if (!configured) return;
  try {
    await signInWithEmailAndPassword(auth, document.getElementById("email").value, document.getElementById("password").value);
  } catch (e) {
    document.getElementById("authStatus").textContent = e.message;
  }
};

window.signUp = async () => {
  if (!configured) return;
  const emailEl = document.getElementById("signupEmail") || document.getElementById("email");
  const passEl = document.getElementById("signupPassword") || document.getElementById("password");
  const email = (emailEl?.value || "").trim();
  const password = passEl?.value || "";
  if (!email || !password) return alert("Enter an email and password (at least 6 characters).");
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await setDoc(doc(db, "users", cred.user.uid), {
      email: cred.user.email || email,
      role: "viewer",
      createdAt: serverTimestamp()
    }, { merge: true });
  } catch (e) {
    const status = document.getElementById("authStatus");
    if (status) status.textContent = e.message;
    else alert(e.message);
  }
};

window.signOutUser = async () => {
  if (auth) await signOut(auth);
};

window.publishPost = async () => {
  if (!currentUser || !["admin", "cadre", "s5"].includes(currentRole)) return alert("You do not have posting permission.");
  const title = document.getElementById("postTitle").value.trim();
  const body = document.getElementById("postBody").value.trim();
  const imageUrl = (document.getElementById("postImageUrl")?.value || "").trim();
  if (!title || !body) return alert("Add a title and post text first.");
  if (imageUrl && !isSafeHttpUrl(imageUrl)) return alert("Enter a valid http:// or https:// image URL.");

  try {
    const attachments = imageUrl ? [{ name: "Post image", url: imageUrl, type: "image/*" }] : [];
    await addDoc(collection(db, "posts"), {
      title,
      body,
      imageUrl: imageUrl || "",
      page: getCurrentPageKey(),
      attachments,
      author: currentUser.email,
      createdAt: serverTimestamp()
    });
    document.getElementById("postTitle").value = "";
    document.getElementById("postBody").value = "";
    if (document.getElementById("postImageUrl")) document.getElementById("postImageUrl").value = "";
    if (document.getElementById("postFiles")) document.getElementById("postFiles").value = "";
    loadPosts();
  } catch (e) {
    alert("Could not publish post: " + e.message);
  }
};

window.deletePost = async postId => {
  if (!currentUser || !["admin", "cadre", "s5"].includes(currentRole)) return alert("You do not have permission to delete posts.");
  if (!confirm("Delete this post?")) return;
  try {
    await deleteDoc(doc(db, "posts", postId));
    loadPosts();
  } catch (e) {
    alert("Could not delete post: " + e.message);
  }
};

window.setRole = async () => {
  if (currentRole !== "admin") return;
  const email = document.getElementById("roleEmail").value.trim(), role = document.getElementById("roleName").value;
  if (!email) return alert("Enter the staff email.");
  const users = await getDocs(collection(db, "users"));
  let target = null;
  users.forEach(d => {
    if ((d.data().email || "").toLowerCase() === email.toLowerCase()) target = d;
  });
  if (!target) return alert("That staff member must sign in once before their account can be assigned a role.");
  await setDoc(doc(db, "users", target.id), { ...target.data(), role }, { merge: true });
  alert("Permission updated.");
};

async function loadPosts() {
  if (!configured) return;
  const box = document.getElementById("posts");
  if (!box) return;
  try {
    const snap = await getDocs(query(collection(db, "posts"), orderBy("createdAt", "desc")));
    const page = getCurrentPageKey();
    box.innerHTML = "";
    snap.forEach(d => {
      const p = d.data();
      if (p.page !== page) return;
      const card = document.createElement("article");
      card.className = "card p-6";
      const h = document.createElement("h3");
      h.className = "font-oswald text-2xl text-grayson-deep";
      h.textContent = p.title;
      const body = document.createElement("p");
      body.className = "text-stone-700 whitespace-pre-wrap mt-3";
      body.textContent = p.body;
      const meta = document.createElement("p");
      meta.className = "text-xs text-stone-400 mt-4";
      meta.textContent = `Posted by ${p.author || "Staff"}`;
      card.append(h, body);

      if (p.imageUrl && isSafeHttpUrl(p.imageUrl)) {
        const img = document.createElement("img");
        img.src = p.imageUrl;
        img.alt = p.title || "Post image";
        img.className = "mt-3 rounded-xl max-h-80 w-full object-cover";
        card.append(img);
      }

      (p.attachments || []).forEach(a => {
        if (!a?.url || !isSafeHttpUrl(a.url)) return;
        const link = document.createElement("a");
        link.href = a.url;
        link.target = "_blank";
        link.rel = "noopener";
        link.className = "block text-grayson-green underline mt-3";
        link.textContent = `Open attachment: ${a.name || "Attachment"}`;
        card.append(link);
        if (a.type?.startsWith("image/") && a.url !== p.imageUrl) {
          const img = document.createElement("img");
          img.src = a.url;
          img.alt = a.name || "Attachment image";
          img.className = "mt-3 rounded-xl max-h-80 w-full object-cover";
          card.append(img);
        }
      });

      card.append(meta);

      if (currentUser && ["admin", "cadre", "s5"].includes(currentRole)) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "mt-4 text-sm text-red-700 border border-red-300 rounded-lg px-3 py-1.5 hover:bg-red-50";
        delBtn.textContent = "Delete post";
        delBtn.onclick = () => window.deletePost(d.id);
        card.append(delBtn);
      }

      box.append(card);
    });
    if (!box.children.length) box.innerHTML = '<div class="card p-6 md:col-span-2"><p class="text-stone-500">No posts yet. Check back for updates.</p></div>';
  } catch (e) {
    box.innerHTML = '<div class="card p-6 md:col-span-2"><p>Could not load posts. Check Firebase setup and security rules.</p></div>';
  }
}
