const view = document.querySelector("#view");
const status = document.querySelector("#status");
const key = "omshala-demo-v2";
let saved;
try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
const bookings = new Set(Array.isArray(saved) ? saved : []);
let profile = "client";
let offset = 0;
let selected = "";
const monday = new Date();
monday.setHours(12, 0, 0, 0);
monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
const lessons = [
  { day: 1, time: "17:00", title: "Hatha Joga", teacher: "Kaja", demoPeople: 4 },
  { day: 2, time: "18:15", title: "Joga z Rafałem", teacher: "Rafał", demoPeople: 3 },
  { day: 3, time: "19:00", title: "Hatha Joga", teacher: "Kaja", demoPeople: 5 },
];
const date = (week, day) => {
  const d = new Date(monday);
  d.setDate(d.getDate() + week * 7 + day);
  return d.toLocaleDateString("pl-PL", {weekday:"short",day:"numeric",month:"short"});
};
const lesson = (id) => lessons[Number(id.split(":")[1])];
const label = (id) => {
  const c = lesson(id);
  return date(Number(id.split(":")[0]), c.day) + " · " + c.time + " · " + c.title;
};
function render() {
  for (const id of ["client", "studio"]) document.querySelector("#" + id).setAttribute("aria-pressed", String(profile === id));
  const detail = selected ? lesson(selected) : null;
  let html = "";
  if (detail) {
    html = '<article class="card"><h2>' + label(selected) + '</h2><p>Prowadzi ' + detail.teacher + '</p>';
    if (profile === "studio") {
      html += "<p>" + (detail.demoPeople + Number(bookings.has(selected))) + "/6 miejsc zajętych.</p><ul>" +
        Array.from({length:detail.demoPeople}, (_,i) => "<li>Uczestnik testowy " + (i+1) + "</li>").join("") +
        (bookings.has(selected) ? "<li>Ty · zapis z profilu klienta</li>" : "") + "</ul>";
    } else {
      html += bookings.has(selected)
        ? '<button data-action="cancel" data-id="' + selected + '">Anuluj zapis</button>'
        : '<label>Terminy <select id="series"><option value="1">Jeden termin</option><option value="4">Co tydzień · 4 terminy</option></select></label> <button class="primary" data-action="book">Potwierdź zapis</button>';
    }
    html += "</article>";
  }
  view.innerHTML = '<div class="actions"><button data-action="prev" ' + (!offset ? "disabled" : "") + '>Poprzedni tydzień</button><button data-action="next" ' + (offset>=11 ? "disabled" : "") + '>Następny tydzień</button></div><p>' + date(offset,0) + " – " + date(offset,6) + '</p><div class="scroll"><div class="days">' +
    Array.from({length:7},(_,day) => "<section><b>"+date(offset,day)+"</b>"+lessons.map((c,i)=>{
      if(c.day!==day)return "";
      const id=offset+":"+i, taken=c.demoPeople+Number(bookings.has(id));
      return '<button data-action="show" data-id="'+id+'">'+c.time+' · '+c.title+'<small>'+ (profile==="studio"?taken+"/6 zapisów":bookings.has(id)?"Twój zapis":"Wolne miejsca: "+(6-taken))+'</small></button>';
    }).join("")+"</section>").join("")+"</div></div>"+html+
    (profile==="client" ? '<article class="card"><h2>Moje zapisy w demo</h2>'+([...bookings].filter(id=>/^\d{1,2}:[0-2]$/.test(id)).sort().map(id=>'<p>'+label(id)+' <button data-action="cancel" data-id="'+id+'">Anuluj</button></p>').join("")||"<p>Brak zapisów.</p>")+"</article>":"");
}
for (const id of ["client","studio"]) document.querySelector("#"+id).onclick = () => { profile=id; status.textContent=""; render(); };
view.onclick = (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const {action,id}=button.dataset;
  if (action==="prev" || action==="next") { offset+=action==="next"?1:-1; selected=""; }
  if (action==="show") selected=id;
  if (action==="cancel") { bookings.delete(id); status.textContent="Zapis testowy anulowany."; }
  if (action==="book") {
    const [week,index]=selected.split(":").map(Number);
    const ids=Array.from({length:Number(document.querySelector("#series").value)},(_,i)=>(week+i)+":"+index);
    if(ids.some(v=>bookings.has(v))) status.textContent="Masz już zapis na co najmniej jeden z tych terminów.";
    else { ids.forEach(v=>bookings.add(v)); status.textContent="Zapis testowy przyjęty. Przełącz na Studio, by zobaczyć listę."; }
  }
  try { localStorage.setItem(key,JSON.stringify([...bookings])); } catch {}
  render();
  if(action==="show") view.querySelector(".card").scrollIntoView({block:"nearest"});
};
render();
