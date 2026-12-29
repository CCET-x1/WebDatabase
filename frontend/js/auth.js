const key = "itchio_demo_guest";
let signedIn = true;
try { signedIn = sessionStorage.getItem(key) !== "1"; } catch { /* 使用目前頁面的記憶體狀態 */ }

export function demoSignedIn() { return signedIn; }
function setDemoSession(active) {
    signedIn = active;
    try {
        if (active) sessionStorage.removeItem(key);
        else sessionStorage.setItem(key, "1");
    } catch { /* 無法使用 SessionStorage 時仍可操作展示帳號 */ }
}

export function mountAuth(onChange) {
    const dialog = document.getElementById("auth-dialog");
    const message = document.getElementById("auth-message");
    const login = document.getElementById("demo-login");
    const logout = document.getElementById("demo-logout");
    function open() {
        login.hidden = demoSignedIn();
        logout.hidden = !demoSignedIn();
        message.textContent = demoSignedIn()
            ? "目前使用展示帳號。收藏與追蹤儲存在此瀏覽器。"
            : "使用展示帳號即可收藏遊戲並查看推薦。收藏與追蹤儲存在此瀏覽器。";
        if (!dialog.open) dialog.showModal();
    }
    document.getElementById("open-auth").addEventListener("click", open);
    login.addEventListener("click", () => { setDemoSession(true); dialog.close(); onChange(); });
    function signOut() {
        setDemoSession(false);
        if (dialog.open) dialog.close();
        onChange();
        document.getElementById("open-auth").focus?.();
    }
    logout.addEventListener("click", signOut);
    document.getElementById("header-demo-logout").addEventListener("click", signOut);
    return open;
}
