import logoPath from "../../styles/logos/logo.svg";
import { PRODUCT_NAME } from "@/app/product-name";

interface LogoProps {
  className?: string;
}

export function Logo({ className = "" }: LogoProps) {
  return (
    <img
      src={logoPath}
      alt={PRODUCT_NAME}
      className={className}
    />
  );
}
