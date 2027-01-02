/** Portrait avatar icons generated from the supplied samples (man/woman/boy/girl). */
import type { JSX } from 'preact';
import { t } from '../../core/i18n';
import {
  PROFILE_AVATARS,
  profileAvatar,
  type FamilyProfile,
  type ProfileAvatar as AvatarKind,
} from '../../store/profiles';

export const AVATAR_KINDS: AvatarKind[] = [...PROFILE_AVATARS];

export const AVATAR_LABEL_KEYS = Object.fromEntries(
  PROFILE_AVATARS.map((id) => [id, `profiles.avatar.${id}`]),
) as Record<AvatarKind, string>;

export function avatarLabel(kind: AvatarKind): string {
  return t(AVATAR_LABEL_KEYS[kind]);
}

export function avatarImageSrc(kind: AvatarKind): string {
  return `./avatars/${kind}.png`;
}

export function ProfileAvatarImage({
  avatar,
  size = 24,
  className,
}: {
  avatar: AvatarKind;
  size?: number;
  className?: string;
}): JSX.Element {
  return (
    <img
      class={`profile-avatar-img ${className || ''}`.trim()}
      src={avatarImageSrc(avatar)}
      width={size}
      height={size}
      alt=""
      draggable={false}
    />
  );
}

export function ProfileAvatar({
  profile,
  size = 24,
  className,
}: {
  profile: Pick<FamilyProfile, 'avatar' | 'kids' | 'name'>;
  size?: number;
  className?: string;
}): JSX.Element {
  return (
    <span class={`profile-avatar ${className || ''}`.trim()} aria-hidden="true">
      <ProfileAvatarImage avatar={profileAvatar(profile)} size={size} className="profile-avatar-fill" />
    </span>
  );
}
