import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, Input } from "../../../../components/ui";
import "./ConsultationListSearch.css";

const searchDelayMilliseconds = 300;

export default function ConsultationListSearch({
	initialValue,
	onSearch,
}: {
	initialValue: string;
	onSearch: (q: string) => void;
}) {
	const [value, setValue] = useState(initialValue);
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	useEffect(() => () => clearTimeout(timer.current), []);
	const submit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		clearTimeout(timer.current);
		onSearch(value.trim());
	};
	const change = (next: string) => {
		setValue(next);
		clearTimeout(timer.current);
		timer.current = setTimeout(
			() => onSearch(next.trim()),
			searchDelayMilliseconds,
		);
	};
	return (
		<form onSubmit={submit} className="consultation-list-search">
			<Input
				type="search"
				aria-label="相談名で検索"
				placeholder="相談名で検索"
				maxLength={100}
				value={value}
				onChange={(event) => change(event.target.value)}
			/>
			<Button type="submit" variant="secondary">
				検索
			</Button>
		</form>
	);
}
