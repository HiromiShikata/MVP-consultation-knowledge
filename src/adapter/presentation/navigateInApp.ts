export function navigateInApp(href: string) {
	history.pushState(null, "", href);
	window.dispatchEvent(new PopStateEvent("popstate"));
}
