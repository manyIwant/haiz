/** Evaluate the small, frozen research classifier against a single-task candidate. */
export function classifyDirective(text, source, frames, checkpoint) {
  const chars=[...text.normalize("NFKC").toLowerCase().replace(/\s+/gu," ")];
  const counts=new Map();
  for (let n=checkpoint.minN;n<=checkpoint.maxN;n++) {
    for (let i=0;i<=chars.length-n;i++) {
      const feature=chars.slice(i,i+n).join("");
      if (Object.hasOwn(checkpoint.vocabulary,feature)) {
        counts.set(feature,1+(counts.get(feature)??0));
      }
    }
  }
  let norm=0,score=0;
  for (const [feature,count] of counts) {
    const [idf,weight]=checkpoint.vocabulary[feature];
    const x=idf*(1+Math.log(count));
    score+=x*weight;
    norm+=x*x;
  }
  const p=1/(1+Math.exp(-(checkpoint.intercept+(norm?score/Math.sqrt(norm):0))));
  const task=frames.filter(f=>f.role==="task");
  const blocked=task.length===1 && source!=="official" && p<checkpoint.threshold &&
    !frames.some(f=>f.role==="cancel"||f.role==="reschedule");
  return {p,threshold:checkpoint.threshold,blocked,evidence:blocked?task[0].span:undefined};
}
