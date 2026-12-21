export function readPositiveLimits(value: unknown): number[] {
	const values = Array.isArray(value) ? value : [value];
	return [...new Set(values.filter((item): item is number =>
		typeof item === 'number' && Number.isFinite(item) && item > 0
	))];
}

export function sampleTimeoutMs(timeLimitsMs: number[], multiplier: number): number {
	if (!Number.isFinite(multiplier) || multiplier <= 0) {
		throw new Error('运行倍率必须是大于 0 的有限数字。');
	}
	if (timeLimitsMs.length === 0 || timeLimitsMs.some(limit => !Number.isFinite(limit) || limit <= 0)) {
		throw new Error('题目没有提供有效的时间限制。');
	}

	const timeout = Math.ceil(Math.min(...timeLimitsMs) * multiplier);
	if (!Number.isSafeInteger(timeout) || timeout > 2_147_483_647) {
		throw new Error('计算出的样例运行时限超出系统定时器可支持的范围。');
	}
	return timeout;
}
