const { Notice } = require("obsidian");
const { BASE_TEMPLATE } = require("../layout/geometry");
const {
  BUILT_IN_TEMPLATE_CSS,
  BUILT_IN_TEMPLATES,
  BUILT_IN_ALIAS_MAP,
  LEGACY_BLUE_TEMPLATE,
  THEME_LABELS,
  BUILT_IN_THEME_MESSAGES,
} = require("./built-ins");
const { scopedCss } = require("./scoped-css");

const TEMPLATE_NAME = /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,47}$/u;
const BUILT_IN_PREFIX = "builtin/";

class ThemeLibrary {
  constructor(app, pluginId, catalog, t, onChange) {
    this.app = app;
    this.catalog = catalog;
    this.t = t;
    this.onChange = onChange;
    this.templateFolder = [app.vault.configDir, "plugins", pluginId, "templates"].join("/");
    this.templates = new Map(Object.entries(BUILT_IN_TEMPLATE_CSS).map(([id, css]) => [id, this.themeRecord(id, css, id)]));
  }

  themeRecord(id, raw, builtInId) {
    const metadata = raw.match(/^\/\* Resume Atelier theme: (.+?) \*\/\r?\n/u);
    const customLabel = !builtInId && TEMPLATE_NAME.test(metadata?.[1] ?? "") ? metadata[1] : id;
    return {
      id,
      label: (builtInId && THEME_LABELS[builtInId]) || customLabel,
      css: metadata ? raw.slice(metadata[0].length) : raw,
      raw,
      builtIn: !!builtInId,
      builtInId,
    };
  }

  builtInTemplateId(id) {
    const qualified = BUILT_IN_PREFIX + id;
    return this.templates.has(qualified) ? qualified : id;
  }

  visibleTemplates(current) {
    const active = this.templateId(current);
    return [...this.templates.values()].filter(theme => theme.builtInId !== LEGACY_BLUE_TEMPLATE || theme.id === active);
  }

  themeName(theme) {
    return theme.builtIn ? this.t(BUILT_IN_THEME_MESSAGES[theme.builtInId]) : theme.label;
  }

  isReservedName(name) {
    const lower = typeof name === "string" ? name.toLowerCase() : "";
    return lower === "紧凑" || BUILT_IN_ALIAS_MAP.has(lower);
  }

  async loadTemplates() {
    const adapter = this.app.vault.adapter;
    try {
      if (!await adapter.exists(this.templateFolder)) return;
      const { files } = await adapter.list(this.templateFolder);
      for (const path of files.sort((a, b) => a.localeCompare(b, "zh"))) {
        const leaf = path.split("/").at(-1);
        if (!leaf.endsWith(".css")) continue;
        const id = leaf.slice(0, -4);
        if (TEMPLATE_NAME.test(id) && id !== BASE_TEMPLATE && id !== "紧凑") {
          this.registerCustomTheme(this.themeRecord(id, await adapter.read(path)));
        }
      }
    } catch (error) {
      console.error("Resume Atelier could not read resume templates", error);
      new Notice(this.t("themesLoadFailed"));
    }
  }

  registerCustomTheme(theme) {
    const builtIn = this.templates.get(theme.id);
    if (builtIn?.builtIn) {
      // A vault may already have a custom CSS file with a newly assigned built-in ID.
      const qualified = BUILT_IN_PREFIX + theme.id;
      this.templates.set(qualified, { ...builtIn, id: qualified });
    }
    this.templates.set(theme.id, theme);
  }

  templateId(name) {
    if (typeof name !== "string" || !name) return undefined;
    if (this.templates.has(name)) return name;
    if (name.startsWith(BUILT_IN_PREFIX)) {
      const id = name.slice(BUILT_IN_PREFIX.length);
      return BUILT_IN_TEMPLATES.includes(id) ? this.builtInTemplateId(id) : undefined;
    }
    const lower = name.toLowerCase();
    const custom = [...this.templates.values()].find(theme => !theme.builtIn && theme.label.toLowerCase() === lower);
    if (custom) return custom.id;
    const builtIn = BUILT_IN_ALIAS_MAP.get(lower);
    return builtIn && this.builtInTemplateId(builtIn);
  }

  templateUsers(id) {
    return this.app.vault.getMarkdownFiles().filter(file =>
      this.templateId(this.app.metadataCache.getFileCache(file)?.frontmatter?.resume_style) === id,
    );
  }

  async saveTemplate(label, css, original) {
    if (!TEMPLATE_NAME.test(label) || (this.isReservedName(label) && label !== original?.label)) {
      throw new Error(this.t("invalidThemeName"));
    }
    if (css.trim() && !scopedCss(css, ".resume-template-preview", document)) {
      throw new Error(this.t("invalidThemeCss"));
    }
    const id = original?.id ?? label;
    if ([...this.templates.values()].some(theme =>
      theme.id !== id && (!theme.builtIn || label !== original?.label)
        && [theme.label, theme.id].some(name => name.toLowerCase() === label.toLowerCase()))) {
      throw new Error(this.t("duplicateTheme"));
    }
    const adapter = this.app.vault.adapter;
    const path = `${this.templateFolder}/${id}.css`;
    if (original) {
      if (original.builtIn || await adapter.read(path) !== original.raw) throw new Error(this.t("themeEditStale"));
      if (css !== original.css && this.templateUsers(id).some(file => this.catalog.isProtected(this.catalog.resume(file)))) {
        throw new Error(this.t("themeProtected"));
      }
    } else if (this.templates.has(id) || await adapter.exists(path)) {
      throw new Error(this.t("duplicateTheme"));
    }
    if (!await adapter.exists(this.templateFolder)) await adapter.mkdir(this.templateFolder);
    const raw = label === id ? css : `/* Resume Atelier theme: ${label} */\n${css}`;
    await adapter.write(path, raw);
    this.templates.set(id, this.themeRecord(id, raw));
    this.onChange();
    return id;
  }

  async deleteTemplate(id) {
    const theme = this.templates.get(id);
    if (!theme || theme.builtIn) throw new Error(this.t("customThemeRequired"));
    if (this.templateUsers(id).length) throw new Error(this.t("themeStillInUse"));
    const adapter = this.app.vault.adapter;
    const path = `${this.templateFolder}/${id}.css`;
    const bin = `${this.templateFolder}/.deleted`;
    const deletedPath = `${bin}/${Date.now()}-${id}.css`;
    if (await adapter.read(path) !== theme.raw) throw new Error(this.t("themeDeleteStale"));
    if (!await adapter.exists(bin)) await adapter.mkdir(bin);
    await adapter.rename(path, deletedPath);
    this.deletedTemplate = { theme, path, deletedPath };
    this.templates.delete(id);
    this.onChange();
  }

  async restoreTemplate(deletedPath = this.deletedTemplate?.deletedPath) {
    const files = await this.deletedThemeFiles();
    const id = deletedPath?.split("/").at(-1)?.match(/^\d+-(.+)\.css$/)?.[1];
    if (!files.includes(deletedPath) || !id || !TEMPLATE_NAME.test(id)) throw new Error(this.t("noThemeToRestore"));
    const adapter = this.app.vault.adapter;
    const theme = this.themeRecord(id, await adapter.read(deletedPath));
    const path = `${this.templateFolder}/${id}.css`;
    if (theme.id === BASE_TEMPLATE || theme.id === "紧凑" || [...this.templates.values()].some(existing =>
      !existing.builtIn && [existing.id, existing.label].some(name =>
        [theme.id, theme.label].some(restored => name.toLowerCase() === restored.toLowerCase())),
    ) || await adapter.exists(path)) {
      throw new Error(this.t("duplicateTheme"));
    }
    await adapter.rename(deletedPath, path);
    this.registerCustomTheme(theme);
    if (this.deletedTemplate?.deletedPath === deletedPath) this.deletedTemplate = null;
    this.onChange();
    return theme.id;
  }

  async deletedThemeFiles() {
    const { adapter } = this.app.vault;
    const folder = `${this.templateFolder}/.deleted`;
    if (!await adapter.exists(folder)) return [];
    return (await adapter.list(folder)).files.filter(path => path.endsWith(".css"));
  }


  async clearDeletedFiles(paths) {
    const adapter = this.app.vault.adapter;
    for (const path of paths) {
      if (await adapter.exists(path)) await adapter.remove(path);
      if (this.deletedTemplate?.deletedPath === path) this.deletedTemplate = null;
    }
  }
}

module.exports = { ThemeLibrary };
