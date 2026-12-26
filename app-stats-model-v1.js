// Session scores, per-work averages and imported season marks have different units.
(() => {
  'use strict';
  const { isSeasonSourceWatch } = window.CineverseDomain;
  const valid = n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 10;
  const mean = values => values.length ? values.reduce((sum,n) => sum + n, 0) / values.length : null;
  const dated = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value));
  const nameOrder = (a,b) => a.name.localeCompare(b.name, 'zh-Hans-CN');
  function frequencies(movies, getter) {
    const counts = new Map();
    for (const movie of movies) {
      for (const name of new Set((getter(movie) || []).map(x => String(x).trim()).filter(Boolean))) {
        counts.set(name, (counts.get(name) || 0) + 1);
      }
    }
    return Array.from(counts, ([name,count]) => ({name,count})).sort((a,b) => b.count - a.count || nameOrder(a,b));
  }
  function analyze(rows, publicScore = () => null) {
    const movies = [...new Map(rows.map(x=>[x.movie.id,x.movie])).values()];
    const sessions = rows.filter(({movie,watch}) => !isSeasonSourceWatch(movie,watch));
    const byMovie = new Map(), ratings = [], milestones = new Set();
    let high = null, rewatch = 0, minutes = 0, counted = 0, missing = 0;
    for (const {movie,watch} of sessions) {
      if (!byMovie.has(movie.id)) byMovie.set(movie.id,{movie,count:0,ratings:[],datedScores:[]});
      const work = byMovie.get(movie.id);
      if (work.count++) rewatch++;
      if (movie.mediaType === 'movie') {
        const runtime = Number(movie.info.runtime);
        if (Number.isFinite(runtime) && runtime > 0) { minutes += runtime; counted++; }
        else missing++;
      }
      if (watch.rating == null || watch.rating === '') continue;
      const score = Number(watch.rating);
      if (!valid(score) || !score) continue;
      ratings.push(score);
      work.ratings.push(score);
      if (dated(watch.date)) work.datedScores.push({date:watch.date,score});
      if (score >= 9) milestones.add(movie.id);
      if (!high || score > high.score || (score === high.score && String(watch.date || '') > high.date))
        high = {movie,score,date:String(watch.date || '')};
    }
    const works = [...byMovie.values()];
    const top = works.filter(w=>w.ratings.length).map(w=>({...w,score:mean(w.ratings)}))
      .sort((a,b)=>b.score - a.score || b.ratings.length - a.ratings.length);
    const genres = new Map();
    let change = null, gap = null, compared = 0;
    for (const {movie,score,datedScores} of top) {
      for (const genre of new Set((movie.info.genres || []).map(x=>String(x).trim()).filter(Boolean))) {
        if (!genres.has(genre)) genres.set(genre,[]);
        genres.get(genre).push(score);
      }
      const publicValue = publicScore(movie);
      if (valid(publicValue)) {
        compared++;
        const diff = Math.abs(score - publicValue);
        if (diff >= 0.05 && (!gap || diff > gap.diff)) gap = {movie,score,publicValue,diff};
      }
      if (datedScores.length < 2) continue;
      datedScores.sort((a,b)=>a.date.localeCompare(b.date));
      for (let i = 1; i < datedScores.length; i++) {
        const first = datedScores[i-1], last = datedScores[i];
        const diff = Math.abs(first.score - last.score);
        if (last.date !== first.date && diff && (!change || diff > change.diff))
          change = {movie,first,last,diff};
      }
    }
    const bestGenre = Array.from(genres, ([name,values]) => ({name,count:values.length,score:mean(values)}))
      .sort((a,b)=>b.score-a.score || b.count-a.count || nameOrder(a,b))[0];
    const repeat = works.filter(w=>w.count>1).sort((a,b)=>b.count-a.count)[0];
    return { movies, sessions, seasonMarks:rows.length-sessions.length, ratings, average:mean(ratings),
      nine:milestones.size, rewatch, minutes, counted, missing, high, repeat, gap, compared, change, bestGenre, top,
      directors:frequencies(movies,m=>m.info.directors), countries:frequencies(movies,m=>m.info.countries),
      genres:frequencies(movies,m=>m.info.genres), tags:frequencies(movies,m=>m.personal.tags) };
  }
  window.CineverseStats = Object.freeze({ analyze, dated });
})();
