import { useState } from "react";
import { navigateInApp } from "../../../../adapter/presentation/navigateInApp";

export default function HeaderUserMenu({
	userName,
	onLogout,
}: {
	userName: string;
	onLogout: () => Promise<void>;
}) {
	const [open, setOpen] = useState(false);
	return (
		<div className="account-menu">
			<button
				type="button"
				className="account-trigger"
				aria-label={`${userName} のメニュー`}
				aria-expanded={open}
				onClick={() => setOpen((current) => !current)}
			>
				{userName}
			</button>
			{open && (
				<div role="menu" className="ui-menu">
					<a
						className="ui-menu-item"
						href="/account"
						role="menuitem"
						onClick={(event) => {
							event.preventDefault();
							setOpen(false);
							navigateInApp("/account");
						}}
					>
						自分のアカウント
					</a>
					<button
						className="ui-menu-item"
						type="button"
						role="menuitem"
						onClick={() => {
							void onLogout().then(() => {
								location.href = "/login";
							});
						}}
					>
						ログアウト
					</button>
				</div>
			)}
		</div>
	);
}
