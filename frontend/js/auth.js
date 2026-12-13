import { getConnection } from "./config.js";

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
        const mock = getConnection().useMock;
        login.hidden = !mock || demoSignedIn();
        logout.hidden = !mock || !demoSignedIn();
        message.textContent = mock
            ? (demoSignedIn() ? "目前使用展示帳號。請勿輸入真實密碼。" : "目前為展示訪客，收藏及追蹤需要展示帳號。")
            : "正式登入與註冊待後端確認驗證契約。";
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
