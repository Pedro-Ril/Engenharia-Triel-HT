import type { ReactNode } from "react";
import styles from "./PageHeader.module.css";

interface PageHeaderProps {
  title: string;
  /* Texto, ou um trecho com marcação (ex.: versão curta para o celular). */
  description?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({
  title,
  description,
  actions,
}: PageHeaderProps) {
  return (
    <header className={styles.container}>
      <div className={styles.content}>
        <h1 className={styles.title}>{title}</h1>

        {description && (
          <p className={styles.description}>
            {description}
          </p>
        )}
      </div>

      {actions && (
        <div className={styles.actions}>
          {actions}
        </div>
      )}
    </header>
  );
}