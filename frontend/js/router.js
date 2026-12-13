export function mountRouter(onRoute) {
    const routes = ["search", "dashboard", "collection"];
    const current = () => routes.includes(location.hash.slice(1)) ? location.hash.slice(1) : "search";
    window.addEventListener("hashchange", () => onRoute(current()));
    onRoute(current());
    return route => {
        if (route === current()) onRoute(route);
        else location.hash = route;
    };
}
