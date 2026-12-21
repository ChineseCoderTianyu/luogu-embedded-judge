export type DifficultyLocale = 'zh-CN' | 'en';

const difficultyNames: Record<DifficultyLocale, string[]> = {
	'zh-CN': ['入门', '普及-', '普及', '普及+/提高-', '提高', '提高+/省选-', '省选/NOI-', 'NOI/NOI+/CTS'],
	en: ['Beginner', 'Basic-', 'Basic', 'Basic+ / Intermediate-', 'Intermediate', 'Intermediate+ / Advanced-', 'Advanced / NOI-', 'NOI / NOI+ / CTS']
};

export function getDifficultyName(difficulty: number, locale: DifficultyLocale): string | undefined {
	if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > difficultyNames[locale].length) {
		return undefined;
	}
	return difficultyNames[locale][difficulty - 1];
}
