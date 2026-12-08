import StrShuffler from "./lib/StrShuffler.js";
import Api from "./lib/api.js";

function setError(err) {
    var element = document.getElementById("error-text");
    if (err) {
        element.style.display = "block";
        element.textContent = "An error occurred: " + err;
    } else {
        element.style.display = "none";
        element.textContent = "";
    }
}

// Turn whatever the user typed into a URL: pass through full URLs, assume
// https:// for bare domains/IPs, and fall back to a web search otherwise.
function normalizeUrl(input) {
    const value = input.trim();
    if (!value) return "https://www.google.com/";
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) return value;
    const hostLike = /^([\w-]+\.)+[a-z]{2,}(:\d+)?([\/?#].*)?$/i;
    const ipLike = /^\d{1,3}(\.\d{1,3}){3}(:\d+)?([\/?#].*)?$/;
    if (hostLike.test(value) || ipLike.test(value)) return "https://" + value;
    return "https://www.google.com/search?q=" + encodeURIComponent(value);
}

window.addEventListener("error", setError);

(function () {
    const api = new Api();
    let sessionPromise = null;

    const LAST_SESSION_KEY = "rammerhead_last_sessionid";
    const LEGACY_SESSION_KEYS = ["rammerhead_sessionids", "rammerhead_default_sessionid"];

    // Wipe any session records left behind by the old saved-sessions UI.
    LEGACY_SESSION_KEYS.forEach((key) => localStorage.removeItem(key));

    // Delete the session created on the previous visit so sessions do not pile
    // up server-side. The id is stored only to clean it up; it is never reused.
    async function deletePreviousSession() {
        const previous = localStorage.getItem(LAST_SESSION_KEY);
        if (!previous) return;
        localStorage.removeItem(LAST_SESSION_KEY);
        try {
            await api.deletesession(previous);
        } catch (err) {
            // Cleanup is best-effort; ignore failures.
        }
    }

    // Create a fresh session and always enable URL shuffling. Sessions are
    // never reused, so every page load starts clean ("reset every time").
    function createSession() {
        if (!sessionPromise) {
            sessionPromise = deletePreviousSession()
                .then(() => api.newsession())
                .then((id) => {
                    // Remember the id only so the next load can delete it.
                    localStorage.setItem(LAST_SESSION_KEY, id);
                    return api.editsession(id, "", true).then(() => id);
                })
                .catch((err) => {
                    // Allow a retry, e.g. once the user has entered a password.
                    sessionPromise = null;
                    throw err;
                });
        }
        return sessionPromise;
    }

    api.get("/mainport").then((data) => {
        var defaultPort = window.location.protocol === "https:" ? 443 : 80;
        var currentPort = window.location.port || defaultPort;
        var mainPort = data || defaultPort;
        if (currentPort != mainPort) window.location.port = mainPort;
    });

    api.needpassword().then((doNeed) => {
        if (doNeed) {
            document.getElementById("password-wrapper").style.display = "";
            // A session cannot be created until the password is provided, so
            // create it as soon as the user enters one.
            document.getElementById("session-password").addEventListener("input", (event) => {
                if (!event.target.value) return;
                createSession().catch(setError);
            });
        } else {
            // No password required: create the fresh session immediately.
            createSession().catch(setError);
        }
    });

    window.addEventListener("load", function () {
        async function go() {
            setError();
            const url = normalizeUrl(document.getElementById("session-url").value);
            try {
                const id = await createSession();
                const shuffleDict = await api.shuffleDict(id);
                if (!shuffleDict) {
                    window.location.href = "/" + id + "/" + url;
                } else {
                    var shuffler = new StrShuffler(shuffleDict);
                    window.location.href = "/" + id + "/" + shuffler.shuffle(url);
                }
            } catch (err) {
                setError(err);
            }
        }
        document.getElementById("session-go").onclick = go;
        document.getElementById("session-url").addEventListener("keydown", (event) => {
            if (event.key === "Enter") go();
        });
    });
})();
