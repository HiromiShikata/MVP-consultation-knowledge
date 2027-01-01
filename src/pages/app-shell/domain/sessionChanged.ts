export const SESSION_CHANGED_EVENT = "consultation-knowledge:session-changed";

export const notifySessionChanged = () => {
	window.dispatchEvent(new Event(SESSION_CHANGED_EVENT));
};
