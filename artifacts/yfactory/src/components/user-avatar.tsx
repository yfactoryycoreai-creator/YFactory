import { useEffect, useState, type CSSProperties } from 'react';
import { UserRound } from 'lucide-react';

export type UserAvatarUserLike = {
  photoURL?: string | null;
  displayName?: string | null;
  email?: string | null;
  providerData?: ReadonlyArray<{ photoURL?: string | null } | null> | null;
};

export function resolveUserPhotoUrl(
  user?: UserAvatarUserLike | null,
  fallbackPhotoUrl?: string | null,
): string | null {
  const candidate =
    user?.photoURL ||
    user?.providerData?.[0]?.photoURL ||
    fallbackPhotoUrl ||
    null;

  if (typeof candidate !== 'string') {
    return null;
  }

  const trimmed = candidate.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return trimmed;
  } catch {
    return null;
  }
}

export type UserAvatarProps = {
  user?: UserAvatarUserLike | null;
  photoURL?: string | null;
  displayName?: string | null;
  email?: string | null;
  size?: number;
  className?: string;
  imgClassName?: string;
  fallbackClassName?: string;
  alt?: string;
  testId?: string;
};

const FALLBACK_BASE_STYLE: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: '9999px',
  flexShrink: 0,
  overflow: 'hidden',
  userSelect: 'none',
  background: 'color-mix(in srgb, var(--app-accent, #eab340) 18%, var(--app-raised, #1f1f1d))',
  border: '1px solid color-mix(in srgb, var(--app-accent, #eab340) 40%, transparent)',
  color: 'var(--app-accent, #eab340)',
  fontWeight: 700,
  lineHeight: 1,
};

export function UserAvatar({
  user,
  photoURL,
  displayName,
  email,
  size,
  className,
  imgClassName,
  fallbackClassName,
  alt = '',
  testId,
}: UserAvatarProps) {
  const resolvedUrl = resolveUserPhotoUrl(user, photoURL);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [resolvedUrl]);

  const resolvedName = displayName ?? user?.displayName ?? '';
  const resolvedEmail = email ?? user?.email ?? '';
  const labelSource = (resolvedName || resolvedEmail).trim();
  const monogram = labelSource ? Array.from(labelSource)[0]?.toUpperCase() ?? '' : '';

  const sizeStyle: CSSProperties | undefined = size
    ? {
        width: size,
        height: size,
        fontSize: Math.max(12, Math.round(size * 0.42)),
      }
    : undefined;

  if (resolvedUrl && !imgError) {
    const mergedImgClass = [className, imgClassName].filter(Boolean).join(' ') || undefined;
    return (
      <img
        src={resolvedUrl}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        className={mergedImgClass}
        style={sizeStyle}
        data-testid={testId}
        onError={() => setImgError(true)}
      />
    );
  }

  const mergedFallbackClass = [className, fallbackClassName].filter(Boolean).join(' ') || undefined;
  const iconSize = size ? Math.max(14, Math.round(size * 0.48)) : 18;

  return (
    <span
      className={mergedFallbackClass}
      style={{ ...FALLBACK_BASE_STYLE, ...sizeStyle }}
      aria-hidden="true"
      data-testid={testId}
    >
      {monogram || <UserRound size={iconSize} />}
    </span>
  );
}
