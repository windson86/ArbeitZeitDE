const clockMinutes = time => /^([01]\d|2[0-3]):[0-5]\d$/.test(time || '') ? Number(time.slice(0,2))*60+Number(time.slice(3)) : null;

export function scheduledDay(schedule, day) {
    if (schedule?.enabled !== true || !/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return null;
    const date=new Date(day+'T00:00:00Z');
    if (!Number.isFinite(date.getTime())) return null;
    const key=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][date.getUTCDay()];
    const weekend=key==='Sat' || key==='Sun';
    if (schedule.workDays ? schedule.workDays[key]!==true : weekend) return null;
    const period=weekend?schedule.weekend?.[key]:{start:schedule.workStart,end:schedule.workEnd,breaks:schedule.breaks};
    const start=clockMinutes(period?.start), end=clockMinutes(period?.end);
    if (start===null || end===null || end<=start) return null;
    let minutes=end-start;
    for (const pause of Object.values(period.breaks || {})) {
        const a=clockMinutes(pause?.start), b=clockMinutes(pause?.end);
        if (pause?.paid!==true && a!==null && b!==null && a>=start && b<=end && b>a) minutes-=b-a;
    }
    return {start:period.start,minutes:Math.max(0,minutes)};
}
