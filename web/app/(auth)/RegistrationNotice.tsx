import { useTranslation } from "react-i18next";
import styles from "./auth.module.css";

export function RegistrationNotice({ unavailable }: { unavailable: boolean }) {
  const { t } = useTranslation();
  return (
    <div className={styles.message} role="status">
      <p>
        {unavailable
          ? t("Could not check registration. Sign in with an existing account or reload to try again.")
          : t("Registration is closed. Sign in with an existing account.")}
      </p>
    </div>
  );
}
