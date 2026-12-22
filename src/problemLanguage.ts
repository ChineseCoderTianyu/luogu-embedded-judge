export type ProblemLanguage = 'zh-CN' | 'en';

export type ProblemStatement = {
	name: string;
	content: Record<string, string>;
};

export type ProblemLanguages = {
	locales: string[];
	originalLocale: string;
	statements: Record<string, ProblemStatement>;
};

const contentKeys = ['background', 'description', 'formatI', 'formatO', 'hint'] as const;
const fallbackLocale = 'zh-CN';

export function parseDefaultLanguage(value: unknown): ProblemLanguage {
	return value === 'en' ? 'en' : fallbackLocale;
}

export function resolveInitialLanguage(locales: readonly string[], originalLocale: string, preferred: string): string {
	if (locales.includes(preferred)) {
		return preferred;
	}
	if (locales.includes(originalLocale)) {
		return originalLocale;
	}
	return locales[0] ?? fallbackLocale;
}

export function resolveProblemLanguages(content: unknown, translations: unknown, fallbackName: string): ProblemLanguages {
	const original = isRecord(content) ? content : {};
	const originalLocale = stringField(original, 'locale') || fallbackLocale;
	const translationMap = isRecord(translations) ? translations : {};
	const locales: string[] = [];
	for (const [locale, value] of Object.entries(translationMap)) {
		if (locale && isRecord(value) && !locales.includes(locale)) {
			locales.push(locale);
		}
	}
	if (!locales.includes(originalLocale)) {
		locales.push(originalLocale);
	}

	const statements: Record<string, ProblemStatement> = {};
	for (const locale of locales) {
		const translationValue = translationMap[locale];
		const translation = isRecord(translationValue) ? translationValue : undefined;
		const contentFields: Record<string, string> = {};
		for (const key of contentKeys) {
			const text = (translation && stringField(translation, key)) ?? stringField(original, key) ?? '';
			if (text) {
				contentFields[key] = text;
			}
		}
		statements[locale] = {
			name: (translation && stringField(translation, 'name')) || stringField(original, 'name') || fallbackName,
			content: contentFields
		};
	}
	return { locales, originalLocale, statements };
}

function stringField(record: Record<string, unknown>, key: string): string | undefined {
	const value = record[key];
	return typeof value === 'string' ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}
