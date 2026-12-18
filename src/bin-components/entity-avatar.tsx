import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

interface EntityAvatarProps {
  type: "user" | "org";
  id: string;
  avatarUrl: string | null;
  size?: "sm" | "md" | "lg";
  editable?: boolean;
  className?: string;
}

const sizeClasses = {
  sm: "size-8",
  md: "size-10",
  lg: "size-12",
};

export function EntityAvatar({
  type,
  avatarUrl,
  size = "sm",
  className,
}: EntityAvatarProps) {
  return (
    <Avatar className={cn(sizeClasses[size], className)}>
      <AvatarImage src={avatarUrl || undefined} alt={`${type} avatar`} />
      <AvatarFallback>{type === "user" ? "U" : "O"}</AvatarFallback>
    </Avatar>
  );
}





