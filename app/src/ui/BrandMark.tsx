import styles from "./BrandMark.module.css";

/** The name as a plain lowercase wordmark; akkeri has no mark of its own yet. */
export function BrandMark({ size = 32 }: { size?: number }) {
	return (
		<span className={styles.wordmark} style={{ fontSize: size * 0.72 }}>
			akkeri
		</span>
	);
}
