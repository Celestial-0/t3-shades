export const THEME_COLOR_ROLES = [
  "canvas",
  "chrome",
  "toolbar",
  "toolbarForeground",
  "toolbarBorder",
  "toolbarControl",
  "toolbarControlForeground",
  "toolbarControlHover",
  "surface",
  "surfaceRaised",
  "surfaceOverlay",
  "text",
  "textMuted",
  "border",
  "input",
  "focus",
  "accent",
  "accentForeground",
  "secondary",
  "secondaryForeground",
  "muted",
  "mutedForeground",
  "placeholder",
  "secondaryLabel",
  "iconMuted",
  "error",
  "errorForeground",
  "errorSurface",
  "warning",
  "warningForeground",
  "warningSurface",
  "update",
  "updateForeground",
  "updateSurface",
  "accentSurface",
  "accentSurfaceForeground",
  "messageSurface",
  "messageForeground",
  "messageAction",
  "messageActionForeground",
  "messageActionHover",
  "codeBackground",
  "codeForeground",
  "searchMatchBackground",
  "searchMatchForeground",
  "searchMatchActiveBackground",
  "searchMatchActiveForeground",
  "sidebar",
  "sidebarForeground",
  "sidebarMutedForeground",
  "sidebarControlSurface",
  "sidebarRowHover",
  "sidebarRowActive",
  "sidebarRowSelected",
  "sidebarBorder",
  "terminalBackground",
  "terminalForeground",
  "terminalCursor",
  "terminalSelection",
  "terminalScrollbar",
  "terminalScrollbarHover"
] as const;

export const THEME_COLOR_ROLE_SET = new Set<string>(THEME_COLOR_ROLES);

export const RESERVED_SHADE_IDS = new Set<string>([
  "system",
  "light",
  "dark",
  "t3-code",
  "t3-chat",
  "grove",
  "ocean",
  "ember",
  "iris"
]);

export const SHADE_ID_REGEX = /^[a-z0-9][a-z0-9-]{0,47}$/;
export const GITHUB_USERNAME_REGEX = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
export const TAG_REGEX = /^[a-z0-9][a-z0-9-]{0,23}$/;
export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const MAX_THEME_NAME_LENGTH = 48;
export const MAX_TAGLINE_LENGTH = 120;
export const MAX_DESCRIPTION_LENGTH = 400;
export const MAX_TAGS = 8;
export const MAX_CSS_LENGTH = 100_000;
export const MAX_BACKGROUND_BYTES = 16 * 1024 * 1024;
export const MAX_THEME_BYTES = 512 * 1024;
export const MAX_MANIFEST_BYTES = 32 * 1024;
export const MAX_REGISTRY_BYTES = 8 * 1024 * 1024;
export const MAX_REGISTRY_ENTRIES = 5000;
export const MAX_IMAGE_DIMENSION = 16384;
export const MAX_IMAGE_PIXELS = 40_000_000;
export const WARN_BACKGROUND_BYTES = 4 * 1024 * 1024;

export const ALLOWED_BACKGROUND_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"] as const;
export const CANONICAL_BACKGROUND_FILENAMES = [
  "background.jpg",
  "background.jpeg",
  "background.png",
  "background.webp"
] as const;

export const DEFAULT_GITHUB_REPOSITORY = "Celestial-0/t3-shades";
export const DEFAULT_GITHUB_BRANCH = "main";
