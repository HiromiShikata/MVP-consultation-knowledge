export const CONTRACT_NOT_ACTIVE_EVENT =
	"consultation-knowledge:contract-not-active";

export const notifyContractNotActive = () => {
	window.dispatchEvent(new Event(CONTRACT_NOT_ACTIVE_EVENT));
};
