import { ProductBrand } from "../../../../components/ui";
import HeaderUserMenu from "./HeaderUserMenu";

export type HeaderBarProps = {
	productName: string;
	tenantName: string;
	userName: string;
	onMenu: () => void;
	navigationOpen: boolean;
	onLogout: () => Promise<void>;
};

export default function HeaderBar({
	productName,
	tenantName,
	userName,
	onMenu,
	navigationOpen,
	onLogout,
}: HeaderBarProps) {
	return (
		<header className="header-bar">
			<button
				className="mobile-navigation-trigger"
				type="button"
				aria-label="メニュー"
				aria-expanded={navigationOpen}
				onClick={onMenu}
			>
				☰
			</button>
			<ProductBrand productName={productName} />
			<span className="tenant-name">{tenantName}</span>
			<HeaderUserMenu userName={userName} onLogout={onLogout} />
		</header>
	);
}
