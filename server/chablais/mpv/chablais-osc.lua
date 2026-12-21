-- Chablais OS — interface de mpv, identique au lecteur intégré (HTML5) du shell :
-- titre en haut sur un dégradé sombre, panneau en verre clair en bas avec la barre de
-- progression verte (curseur orange) et la rangée de boutons : −10 s, lecture (vert),
-- +30 s, temps, Sous-titres, Vitesse, fermer. Focus orange comme dans le shell.
--
-- Télécommande / clavier : ← → changer de bouton (sur la barre : reculer / avancer),
-- ↑ ↓ entre la barre et les boutons, OK activer, Retour / Échap quitter.
-- Interface masquée : ← → reculer / avancer, OK pause. Souris : clic sur les boutons
-- et sur la barre, clic droit pour quitter.
local assdraw = require("mp.assdraw")
local overlay = mp.create_osd_overlay("ass-events")

-- couleurs du thème (ASS : &HBBGGRR&)
local WHITE, INK, INK2 = "FFFFFF", "1E2618", "4B5744"
local GREEN, ORANGE = "6BB32F", "3D8AFF"
local FONT = "Inter"

local SPEEDS = {1, 1.25, 1.5, 2, 0.5, 0.75}
local visible_until, hint_until, hint_text = 0, 0, ""
local focus = 2                 -- 0 = barre, 1.. = boutons (2 = lecture, comme le shell)
local buttons = {}              -- zones cliquables calculées au dernier dessin
local bar_zone = nil
local sub_pos = nil             -- position des sous-titres appliquée (au-dessus du panneau quand il est là)

local function place_subs(pct)
  if pct ~= sub_pos then sub_pos = pct; mp.set_property_number("sub-pos", pct) end
end

-- ------------------------------------------------------------------ données
local function sub_tracks()
  local out = {}
  for _, t in ipairs(mp.get_property_native("track-list") or {}) do
    if t.type == "sub" then out[#out + 1] = t end
  end
  return out
end

local function sub_label()
  local sid = mp.get_property_native("sid")
  if not sid or sid == false or sid == "no" then return nil end
  for _, t in ipairs(sub_tracks()) do
    if t.id == sid then return t.title or t.lang or ("piste " .. t.id) end
  end
  return "piste " .. tostring(sid)
end

local function speed_label()
  local sp = mp.get_property_number("speed", 1)
  return (string.format("%.2f", sp):gsub("0+$", ""):gsub("%.$", "")):gsub("%.", ",") .. "×"
end

local function fmt(t)
  if not t or t < 0 then return "0:00" end
  t = math.floor(t)
  local h, m, s = math.floor(t / 3600), math.floor(t / 60) % 60, t % 60
  if h > 0 then return string.format("%d:%02d:%02d", h, m, s) end
  return string.format("%d:%02d", m, s)
end

local function esc(s) return (tostring(s or ""):gsub("[{}\\]", "")) end

-- ------------------------------------------------------------------ dessin
local function alpha(a) return string.format("%02X", math.floor((1 - a) * 255 + 0.5)) end

local function shape(a, color, opacity, draw, extra)
  a:new_event()
  a:append(string.format("{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H%s&\\1a&H%s&%s}", color, alpha(opacity), extra or ""))
  a:draw_start(); draw(a); a:draw_stop()
end

local function text(a, x, y, an, size, color, str, bold, opacity)
  a:new_event()
  a:append(string.format("{\\an%d\\pos(%d,%d)\\fn%s\\fs%d\\bord0\\shad0\\b%d\\1c&H%s&\\1a&H%s&}%s",
    an, math.floor(x), math.floor(y), FONT, math.floor(size), bold and 1 or 0, color, alpha(opacity or 1), str))
end

local function poly(a, pts)
  a:move_to(pts[1][1], pts[1][2])
  for i = 2, #pts do a:line_to(pts[i][1], pts[i][2]) end
end

-- anneau partiel (flèches −10 / +30) : contour extérieur puis intérieur à rebours
local function arc(a, cx, cy, r, th, a0, a1)
  local pts, n = {}, 28
  for i = 0, n do
    local t = math.rad(a0 + (a1 - a0) * i / n)
    pts[#pts + 1] = {cx + (r + th / 2) * math.cos(t), cy + (r + th / 2) * math.sin(t)}
  end
  for i = n, 0, -1 do
    local t = math.rad(a0 + (a1 - a0) * i / n)
    pts[#pts + 1] = {cx + (r - th / 2) * math.cos(t), cy + (r - th / 2) * math.sin(t)}
  end
  poly(a, pts)
end

-- trait épais de (x0,y0) à (x1,y1)
local function line(a, x0, y0, x1, y1, th)
  local dx, dy = x1 - x0, y1 - y0
  local l = math.sqrt(dx * dx + dy * dy)
  local nx, ny = -dy / l * th / 2, dx / l * th / 2
  poly(a, {{x0 + nx, y0 + ny}, {x1 + nx, y1 + ny}, {x1 - nx, y1 - ny}, {x0 - nx, y0 - ny}})
end

-- icônes du shell (grille 24×24, trait 2), centrées sur (cx, cy), taille s
local function icon(a, name, cx, cy, s, color, R)
  local u = s / 24
  local X = function(v) return cx + (v - 12) * u end
  local Y = function(v) return cy + (v - 12) * u end
  local th = 2.1 * u
  if name == "play" then
    shape(a, color, 1, function(d) poly(d, {{X(7.5), Y(5)}, {X(19), Y(12)}, {X(7.5), Y(19)}}) end)
  elseif name == "pause" then
    shape(a, color, 1, function(d)
      d:round_rect_cw(X(6.5), Y(5), X(10.2), Y(19), u)
      d:round_rect_cw(X(13.8), Y(5), X(17.5), Y(19), u)
    end)
  elseif name == "close" then
    shape(a, color, 1, function(d) line(d, X(6), Y(6), X(18), Y(18), th) end)
    shape(a, color, 1, function(d) line(d, X(18), Y(6), X(6), Y(18), th) end)
  elseif name == "back10" or name == "fwd30" then
    local back = name == "back10"
    -- cercle ouvert en haut, côté de la flèche
    shape(a, color, 1, function(d)
      if back then arc(d, X(12), Y(12), 7 * u, th, -135, 180) else arc(d, X(12), Y(12), 7 * u, th, 0, 315) end
    end)
    shape(a, color, 1, function(d)
      if back then line(d, X(5), Y(4.5), X(5), Y(8.6), th); line(d, X(4.2), Y(8), X(8.5), Y(8), th)
      else line(d, X(19), Y(4.5), X(19), Y(8.6), th); line(d, X(19.8), Y(8), X(15.5), Y(8), th) end
    end)
    text(a, X(12), Y(12.4), 5, 7.8 * u, color, back and "10" or "30", true)
  elseif name == "subtitles" then
    shape(a, color, 1, function(d)
      d:round_rect_cw(X(3) - th / 2, Y(5) - th / 2, X(21) + th / 2, Y(19) + th / 2, 3 * u)
      d:round_rect_ccw(X(3) + th / 2, Y(5) + th / 2, X(21) - th / 2, Y(19) - th / 2, 2 * u)
    end)
    shape(a, color, 1, function(d)
      line(d, X(6.5), Y(13), X(10.5), Y(13), th); line(d, X(12.5), Y(13), X(17.5), Y(13), th)
      line(d, X(6.5), Y(16), X(13.5), Y(16), th); line(d, X(15.5), Y(16), X(17.5), Y(16), th)
    end)
  end
end

-- bouton du shell : pilule claire (ou ronde verte pour lecture), anneau orange si focus
local function draw_button(a, b, focused, R)
  local x0, y0, x1, y1 = b.x0, b.y0, b.x1, b.y1
  local r = (y1 - y0) / 2
  if focused then
    local g = 0.42 * R
    shape(a, ORANGE, 1, function(d) d:round_rect_cw(x0 - g, y0 - g, x1 + g, y1 + g, r + g) end)
    local w = 0.22 * R
    shape(a, WHITE, 1, function(d) d:round_rect_cw(x0 - w, y0 - w, x1 + w, y1 + w, r + w) end)
  end
  if b.primary then
    shape(a, GREEN, 1, function(d) d:round_rect_cw(x0, y0, x1, y1, r) end)
  else
    shape(a, WHITE, 1, function(d) d:round_rect_cw(x0, y0, x1, y1, r) end, "\\bord1\\3c&HE8EEEA&")
  end
  local fg = b.primary and WHITE or INK
  local isz = (b.primary and 2.2 or (b.label and 1.35 or ((b.icon == "back10" or b.icon == "fwd30") and 2.1 or 1.6))) * R
  if b.label then
    local tw = b.tw
    local start = (x0 + x1) / 2 - tw / 2
    if b.icon then
      icon(a, b.icon, start + isz / 2, (y0 + y1) / 2, isz, fg, R)
      start = start + isz + 0.6 * R
    end
    text(a, start, (y0 + y1) / 2, 4, 1.25 * R, fg, esc(b.label), true)
  else
    icon(a, b.icon, (x0 + x1) / 2, (y0 + y1) / 2, isz, fg, R)
  end
end

-- largeur approximative d'un texte (Inter, gras) : ~0,56 em par caractère
local function tw(s, size)
  local n = select(2, s:gsub("[^\128-\191]", ""))     -- caractères UTF-8 (Lua 5.1 : pas de utf8.len)
  return n * size * 0.56
end

local function render()
  local w, h = mp.get_osd_size()
  local now = mp.get_time()
  local show = w and w > 0 and now <= visible_until
  local hint = w and w > 0 and now <= hint_until
  if not show then place_subs(100) end
  if not show and not hint then
    overlay.data = ""; overlay:update(); buttons = {}; bar_zone = nil
    return
  end
  overlay.res_x, overlay.res_y = w, h
  -- même unité que le shell : 1rem = largeur / 120 (hauteur / 67,5 si écran étroit)
  local R = (w / h > 4 / 3) and (w / 120) or (h / 67.5)
  local a = assdraw.ass_new()

  if show then
    local pos = mp.get_property_number("time-pos", 0) or 0
    local dur = mp.get_property_number("duration", 0) or 0
    local paused = mp.get_property_bool("pause", false)
    local title = esc(mp.get_property("media-title", ""))

    -- haut : dégradé sombre et titre
    -- une bande noire très floutée : dégradé continu, sans marches
    shape(a, "000000", 0.72, function(d) d:rect_cw(-8 * R, -8 * R, w + 8 * R, 4.5 * R) end, string.format("\\blur%d", math.floor(3.2 * R)))
    text(a, 3.4 * R, 2.4 * R, 7, 1.9 * R, WHITE, title, true)

    -- bas : panneau en verre clair
    local px0, px1 = 2.6 * R, w - 2.6 * R
    local ph = (1.4 + 0.2 + 0.7 + 1.0 + 5.4 + 1.2) * R
    local py1 = h - 2.4 * R
    local py0 = py1 - ph
    -- pas de flou d'arrière-plan possible dans mpv : verre plus opaque que dans le shell
    shape(a, "000000", 0.05, function(d) d:round_rect_cw(px0, py0 + 0.3 * R, px1, py1 + 0.3 * R, 2.2 * R) end, "\\blur6")
    shape(a, WHITE, 0.94, function(d) d:round_rect_cw(px0, py0, px1, py1, 2.2 * R) end, "\\bord1\\3c&HFFFFFF&")
    place_subs(math.max(50, math.floor((py0 - 1.2 * R) / h * 100)))

    -- barre de progression
    local bx0, bx1 = px0 + 1.8 * R, px1 - 1.8 * R
    local by = py0 + (1.4 + 0.2 + 0.35) * R
    local bt = 0.7 * R
    bar_zone = {x0 = bx0, x1 = bx1, y0 = by - 1.2 * R, y1 = by + 1.2 * R}
    if focus == 0 then
      shape(a, ORANGE, 1, function(d) d:round_rect_cw(bx0 - 0.38 * R, by - bt / 2 - 0.38 * R, bx1 + 0.38 * R, by + bt / 2 + 0.38 * R, bt) end)
      shape(a, WHITE, 1, function(d) d:round_rect_cw(bx0 - 0.2 * R, by - bt / 2 - 0.2 * R, bx1 + 0.2 * R, by + bt / 2 + 0.2 * R, bt) end)
    end
    shape(a, INK, 0.14, function(d) d:round_rect_cw(bx0, by - bt / 2, bx1, by + bt / 2, bt / 2) end)
    if dur > 0 then
      local cache = mp.get_property_number("demuxer-cache-time", 0) or 0
      local cx = bx0 + (bx1 - bx0) * math.min(1, math.max(pos, cache) / dur)
      shape(a, GREEN, 0.25, function(d) d:round_rect_cw(bx0, by - bt / 2, cx, by + bt / 2, bt / 2) end)
      local px = bx0 + (bx1 - bx0) * math.min(1, pos / dur)
      if px > bx0 + 1 then
        shape(a, GREEN, 1, function(d) d:round_rect_cw(bx0, by - bt / 2, px, by + bt / 2, bt / 2) end)
      end
      local kr = (focus == 0 and 1.04 or 0.8) * R
      shape(a, ORANGE, 1, function(d) d:round_rect_cw(px - kr, by - kr, px + kr, by + kr, kr) end, string.format("\\bord%.1f\\3c&HFFFFFF&", 0.22 * R))
    end

    -- rangée de boutons
    local ry0 = by + bt / 2 + 1.0 * R
    local cy = ry0 + 5.4 * R / 2
    local list = {}
    local function add(b) list[#list + 1] = b end
    local x = bx0
    local function iconbtn(id, ico, size, primary)
      local s = size * R
      add({id = id, icon = ico, primary = primary, x0 = x, y0 = cy - s / 2, x1 = x + s, y1 = cy + s / 2})
      x = x + s + 0.9 * R
    end
    iconbtn("back", "back10", 4.2)
    iconbtn("toggle", paused and "play" or "pause", 5.4, true)
    iconbtn("fwd", "fwd30", 4.2)
    -- temps
    local tstr = fmt(pos) .. (dur > 0 and (" / " .. fmt(dur)) or "")
    text(a, x + 0.3 * R, cy, 4, 1.1 * R, INK2, tstr, true)
    -- à droite : fermer, vitesse, sous-titres (de droite à gauche)
    local right = {}
    local xr = bx1
    local function pill(id, label, ico)
      local width = tw(label, 1.25 * R) + (ico and 1.95 * R or 0) + 4 * R
      local b = {id = id, label = label, icon = ico, tw = tw(label, 1.25 * R) + (ico and 1.95 * R or 0),
        x0 = xr - width, y0 = cy - 2.1 * R, x1 = xr, y1 = cy + 2.1 * R}
      xr = xr - width - 0.9 * R
      table.insert(right, 1, b)
    end
    local s = 4.2 * R
    table.insert(right, 1, {id = "close", icon = "close", x0 = xr - s, y0 = cy - s / 2, x1 = xr, y1 = cy + s / 2})
    xr = xr - s - 0.9 * R
    pill("speed", "Vitesse " .. speed_label())
    local sl = sub_label()
    pill("subs", sl and ("Sous-titres : " .. sl) or "Sous-titres", "subtitles")
    for _, b in ipairs(right) do add(b) end

    if focus > #list then focus = #list end
    for i, b in ipairs(list) do draw_button(a, b, focus == i, R) end
    buttons = list
  else
    buttons = {}; bar_zone = nil
  end

  -- indication de saut (« −10 s ») au centre, comme le shell
  if hint then
    local R = (w / h > 4 / 3) and (w / 120) or (h / 67.5)
    local width = tw(hint_text, 1.6 * R) + 4 * R
    shape(a, WHITE, 0.9, function(d) d:round_rect_cw(w / 2 - width / 2, h / 2 - 2.2 * R, w / 2 + width / 2, h / 2 + 2.2 * R, 2.2 * R) end, "\\bord1\\3c&HFFFFFF&")
    text(a, w / 2, h / 2, 5, 1.6 * R, INK, esc(hint_text), true)
  end
  overlay.data = a.text
  overlay:update()
end

-- ------------------------------------------------------------------ comportement
local function hold()
  -- en pause : l'interface reste ; en lecture : elle s'efface après 4 s, comme le shell
  return mp.get_property_bool("pause", false) and 1e9 or 4
end

local function show(sec) visible_until = mp.get_time() + (sec or hold()); render() end
local function shown() return mp.get_time() <= visible_until end

local function seek(d)
  mp.commandv("seek", d, "relative")
  hint_text = (d < 0 and "−" or "+") .. math.abs(d) .. " s"
  hint_until = mp.get_time() + 0.9
  render()
end

local function cycle_subs()
  local tracks = sub_tracks()
  if #tracks == 0 then mp.osd_message("Aucun sous-titre pour cette vidéo", 2); return end
  local sid = mp.get_property_native("sid")
  local nxt = tracks[1].id
  if sid and sid ~= false and sid ~= "no" then
    nxt = "no"
    for i, t in ipairs(tracks) do
      if t.id == sid and tracks[i + 1] then nxt = tracks[i + 1].id end
    end
  end
  mp.set_property("sid", tostring(nxt))
end

local function cycle_speed()
  local sp, idx = mp.get_property_number("speed", 1), 0
  for i, v in ipairs(SPEEDS) do if math.abs(v - sp) < 0.01 then idx = i end end
  mp.set_property_number("speed", SPEEDS[idx % #SPEEDS + 1])
end

local function activate(id)
  if id == "back" then seek(-10)
  elseif id == "fwd" then seek(30)
  elseif id == "toggle" then mp.commandv("cycle", "pause")
  elseif id == "subs" then cycle_subs()
  elseif id == "speed" then cycle_speed()
  elseif id == "close" then mp.commandv("quit")
  end
  show()
end

local function key(name)
  if not shown() then
    -- interface masquée : ← → sautent, OK met en pause, ↑ ↓ font apparaître
    if name == "left" then seek(-10); return end
    if name == "right" then seek(10); return end
    if name == "ok" then mp.commandv("cycle", "pause"); show(); return end
    show(); return
  end
  if name == "up" then focus = 0
  elseif name == "down" then if focus == 0 then focus = 2 end
  elseif name == "left" then
    if focus == 0 then seek(-10) elseif focus > 1 then focus = focus - 1 end
  elseif name == "right" then
    if focus == 0 then seek(10) elseif focus < #buttons then focus = focus + 1 end
  elseif name == "ok" then
    if focus == 0 then mp.commandv("cycle", "pause")
    elseif buttons[focus] then activate(buttons[focus].id); return end
  end
  show()
end

for k, n in pairs({LEFT = "left", RIGHT = "right", UP = "up", DOWN = "down", ENTER = "ok", KP_ENTER = "ok"}) do
  mp.add_forced_key_binding(k, "chablais-" .. k, function() key(n) end, {repeatable = (n == "left" or n == "right")})
end

local function inside(z, x, y) return z and x >= z.x0 and x <= z.x1 and y >= z.y0 and y <= z.y1 end

mp.add_forced_key_binding("MOUSE_MOVE", "chablais-mouse", function() show() end)
mp.add_forced_key_binding("MBTN_LEFT", "chablais-click", function()
  local x, y = mp.get_mouse_pos()
  if not shown() then show(); return end
  for i, b in ipairs(buttons) do
    if inside(b, x, y) then focus = i; activate(b.id); return end
  end
  if inside(bar_zone, x, y) then
    local dur = mp.get_property_number("duration", 0) or 0
    if dur > 0 then
      local f = math.min(1, math.max(0, (x - bar_zone.x0) / (bar_zone.x1 - bar_zone.x0)))
      mp.commandv("seek", f * dur, "absolute")
    end
    focus = 0; show(); return
  end
  mp.commandv("cycle", "pause"); show()
end)

-- commandes envoyées par le serveur (télécommande du téléphone)
mp.register_script_message("chablais-osc-show", function() show() end)
mp.register_script_message("chablais-sub-cycle", function() cycle_subs(); show() end)
mp.register_script_message("chablais-speed-cycle", function() cycle_speed(); show() end)
mp.register_script_message("chablais-speed-set", function(v) mp.set_property_number("speed", tonumber(v) or 1); show() end)

mp.observe_property("pause", "bool", function() show() end)
mp.observe_property("sid", "native", function() if shown() then render() end end)
mp.observe_property("speed", "number", function() if shown() then render() end end)
mp.observe_property("osd-dimensions", "native", function() render() end)
mp.register_event("file-loaded", function() focus = 2; show(5) end)
mp.add_periodic_timer(0.25, render)
