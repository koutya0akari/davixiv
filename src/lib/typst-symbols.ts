// Typst の数式の名前と KaTeX の命令の対応表. 名前は Typst 0.14 のもの (以前の版の別名も含む).
// 値が文字だけのものは, そのまま KaTeX に渡せる文字である.

const table = (s: string): Record<string, string> =>
  Object.fromEntries(
    s
      .trim()
      .split(/;\s+|\s*\n\s*/)
      .filter(Boolean)
      .map((x) => {
        const i = x.indexOf(" ");
        return [x.slice(0, i), x.slice(i + 1).trim()];
      }),
  );

/** 関係の記号. Typst では上下の添字が真上・真下に付く. */
export const RELATIONS = table(String.raw`
  eq =; eq.not \neq; eq.def \stackrel{\text{def}}{=}; eq.est \stackrel{?}{=}; eq.triple \equiv; eq.triple.not \not\equiv; equiv \equiv; equiv.not \not\equiv
  colon.eq \coloneqq; colon.double.eq \Coloneqq; eq.colon \eqqcolon; colon :
  lt <; lt.eq \le; lt.not \nless; lt.eq.not \nleq; lt.eq.slant \leqslant; lt.double \ll; lt.triple \lll; lt.approx \lessapprox; lt.tilde \lesssim; lt.neq \lneq; lt.gt \lessgtr
  gt >; gt.eq \ge; gt.not \ngtr; gt.eq.not \ngeq; gt.eq.slant \geqslant; gt.double \gg; gt.triple \ggg; gt.approx \gtrapprox; gt.tilde \gtrsim; gt.neq \gneq; gt.lt \gtrless
  lt.tri \vartriangleleft; lt.tri.eq \trianglelefteq; lt.tri.not \ntriangleleft; lt.tri.eq.not \ntrianglelefteq
  gt.tri \vartriangleright; gt.tri.eq \trianglerighteq; gt.tri.not \ntriangleright; gt.tri.eq.not \ntrianglerighteq
  tilde.basic \sim; approx \approx; approx.eq \approxeq; approx.not \not\approx; prop \propto; asymp \asymp
  tilde.op \sim; tilde.not \nsim; tilde.eq \simeq; tilde.eq.not \not\simeq; tilde.equiv \cong; tilde.equiv.not \not\cong; tilde.rev \backsim
  prec \prec; prec.eq \preceq; prec.not \nprec; prec.curly.eq \preccurlyeq; prec.tilde \precsim; succ \succ; succ.eq \succeq; succ.not \nsucc; succ.curly.eq \succcurlyeq; succ.tilde \succsim
  in \in; in.not \notin; in.rev \ni; in.rev.not \not\ni; in.small \in
  subset \subset; subset.eq \subseteq; subset.neq \subsetneq; subset.not \not\subset; subset.eq.not \nsubseteq; subset.double \Subset; subset.sq \sqsubset; subset.eq.sq \sqsubseteq; subset.sq.eq \sqsubseteq
  supset \supset; supset.eq \supseteq; supset.neq \supsetneq; supset.not \not\supset; supset.eq.not \nsupseteq; supset.double \Supset; supset.sq \sqsupset; supset.eq.sq \sqsupseteq; supset.sq.eq \sqsupseteq
  divides \mid; divides.not \nmid; parallel \parallel; parallel.not \nparallel; perp \perp; models \models
  tack.r \vdash; tack.r.not \nvdash; tack.r.double \vDash; tack.r.double.not \nvDash; tack.l \dashv; forces \Vdash; forces.not \nVdash
  arrow.r \to; arrow.r.long \longrightarrow; arrow.r.bar \mapsto; arrow.r.long.bar \longmapsto; arrow.r.not \nrightarrow
  arrow.r.double \Rightarrow; arrow.r.double.long \Longrightarrow; arrow.r.double.not \nRightarrow; arrow.r.triple \Rrightarrow
  arrow.r.hook \hookrightarrow; arrow.r.twohead \twoheadrightarrow; arrow.r.tail \rightarrowtail; arrow.r.squiggly \rightsquigarrow; arrow.r.long.squiggly \rightsquigarrow; arrow.r.wave \rightsquigarrow
  arrow.r.tilde \xrightarrow{\sim}; arrow.r.dashed \dashrightarrow; arrow.r.loop \looparrowright
  arrow.l \leftarrow; arrow.l.long \longleftarrow; arrow.l.bar ↤; arrow.l.not \nleftarrow
  arrow.l.double \Leftarrow; arrow.l.double.long \Longleftarrow; arrow.l.double.not \nLeftarrow; arrow.l.triple \Lleftarrow
  arrow.l.hook \hookleftarrow; arrow.l.twohead \twoheadleftarrow; arrow.l.tail \leftarrowtail; arrow.l.tilde \xleftarrow{\sim}; arrow.l.dashed \dashleftarrow; arrow.l.loop \looparrowleft
  arrow.l.r \leftrightarrow; arrow.l.r.long \longleftrightarrow; arrow.l.r.not \nleftrightarrow; arrow.l.r.double \Leftrightarrow; arrow.l.r.double.long \Longleftrightarrow; arrow.l.r.double.not \nLeftrightarrow; arrow.l.r.wave \leftrightsquigarrow
  arrow.t \uparrow; arrow.t.double \Uparrow; arrow.b \downarrow; arrow.b.double \Downarrow; arrow.t.b \updownarrow; arrow.t.b.double \Updownarrow
  arrow.tr \nearrow; arrow.br \searrow; arrow.tl \nwarrow; arrow.bl \swarrow; arrow.cw \circlearrowright; arrow.ccw \circlearrowleft
  arrows.rr \rightrightarrows; arrows.ll \leftleftarrows; arrows.lr \leftrightarrows; arrows.rl \rightleftarrows; arrows.tt \upuparrows; arrows.bb \downdownarrows
  harpoon.rt \rightharpoonup; harpoon.rb \rightharpoondown; harpoon.lt \leftharpoonup; harpoon.lb \leftharpoondown; harpoons.rtlb \rightleftharpoons; harpoons.ltrb \leftrightharpoons
  multimap \multimap
`);

const OTHERS = table(String.raw`
  alpha \alpha; beta \beta; gamma \gamma; delta \delta; epsilon \varepsilon; epsilon.alt \epsilon; zeta \zeta; eta \eta; theta \theta; theta.alt \vartheta; iota \iota
  kappa \kappa; kappa.alt \varkappa; lambda \lambda; mu \mu; nu \nu; xi \xi; omicron \omicron; pi \pi; pi.alt \varpi; rho \rho; rho.alt \varrho; sigma \sigma; sigma.alt \varsigma
  tau \tau; upsilon \upsilon; phi \varphi; phi.alt \phi; chi \chi; psi \psi; omega \omega; digamma \digamma
  Alpha \mathrm{A}; Beta \mathrm{B}; Gamma \Gamma; Delta \Delta; Epsilon \mathrm{E}; Zeta \mathrm{Z}; Eta \mathrm{H}; Theta \Theta; Iota \mathrm{I}; Kappa \mathrm{K}; Lambda \Lambda; Mu \mathrm{M}; Nu \mathrm{N}
  Xi \Xi; Omicron \mathrm{O}; Pi \Pi; Rho \mathrm{P}; Sigma \Sigma; Tau \mathrm{T}; Upsilon \Upsilon; Phi \Phi; Chi \mathrm{X}; Psi \Psi; Omega \Omega
  aleph \aleph; alef \aleph; beth \beth; bet \beth; gimel \gimel; gimmel \gimel; daleth \daleth; dalet \daleth
  oo \infty; infinity \infty; partial \partial; diff \partial; nabla \nabla; gradient \nabla; laplace \Delta; planck \hbar; planck.reduce \hbar; ell \ell; Re \Re; Im \Im; dotless.i \imath; dotless.j \jmath
  forall \forall; exists \exists; exists.not \nexists; not \neg; and \land; or \lor; top \top; bot \bot; tack.t \bot; tack.b \top; therefore \therefore; because \because; qed \blacksquare
  emptyset \varnothing; nothing \varnothing; without \setminus; backslash \backslash; complement \complement; angle \angle; angle.arc \measuredangle; angle.spheric \sphericalangle; degree \degree
  plus +; plus.minus \pm; minus.plus \mp; minus -; plus.o \oplus; plus.circle \oplus; plus.square \boxplus; minus.o \ominus; minus.circle \ominus; minus.square \boxminus; plus.dot \dotplus
  times \times; times.o \otimes; times.circle \otimes; times.square \boxtimes; times.l \ltimes; times.r \rtimes; times.three.l \leftthreetimes; times.three.r \rightthreetimes; times.div \divideontimes; div \div; ratio \mathrel{:}
  dot \cdot; dot.op \cdot; dot.c \cdot; dot.o \odot; dot.circle \odot; dot.square \boxdot; ast *; ast.op *; ast.op.o \circledast; ast.o \circledast; ast.circle \circledast; star \star; star.op \star; bullet \bullet
  compose \circ; compose.o \circledcirc; convolve *; smash \wedge; wreath \wr; amalg \amalg; slash /; percent \%; dollar \$; hash \#; amp \&; at @; excl !; quest ?; comma ,; semi ;; tilde \sim; bar |; dash -; dash.en \text{–}; dash.em \text{—}; section \S; pilcrow \P; dagger \dagger; dagger.double \ddagger
  union \cup; union.big \bigcup; union.sq \sqcup; union.sq.big \bigsqcup; union.plus \uplus; union.plus.big \biguplus; union.double \Cup; union.dot \mathbin{\dot\cup}; union.dot.big \biguplus
  inter \cap; inter.big \bigcap; inter.sq \sqcap; inter.double \Cap; sect \cap; sect.big \bigcap; sect.sq \sqcap; sect.double \Cap
  and.big \bigwedge; and.curly \curlywedge; or.big \bigvee; or.curly \curlyvee; xor \oplus; xor.big \bigoplus; plus.o.big \bigoplus; plus.circle.big \bigoplus; times.o.big \bigotimes; times.circle.big \bigotimes; dot.o.big \bigodot; dot.circle.big \bigodot
  sum \sum; product \prod; product.co \coprod; integral \int; integral.double \iint; integral.triple \iiint; integral.cont \oint; integral.surf \oiint; integral.vol \oiiint
  dots \ldots; dots.h \ldots; dots.l \ldots; dots.c \cdots; dots.h.c \cdots; dots.v \vdots; dots.down \ddots; dots.up \mathinner{⋰}
  diamond.stroked.small \diamond; diamond.small \diamond; diamond \Diamond; diamond.stroked \Diamond; square \square; square.stroked \square; square.filled \blacksquare; triangle.stroked.t \triangle; triangle.t \triangle; triangle \triangle; triangle.stroked.b \triangledown; triangle.b \triangledown
  triangle.stroked.r \triangleright; triangle.r \triangleright; triangle.stroked.l \triangleleft; triangle.l \triangleleft; triangle.filled.t \blacktriangle; triangle.filled.b \blacktriangledown; triangle.filled.r \blacktriangleright; triangle.filled.l \blacktriangleleft
  lozenge.stroked \lozenge; lozenge \lozenge; lozenge.filled \blacklozenge; circle.stroked \bigcirc; circle \bigcirc; circle.small \circ; circle.filled.small \bullet; star.stroked ☆; star.filled \bigstar; checkmark \checkmark; suit.spade \spadesuit; suit.heart \heartsuit; suit.diamond \diamondsuit; suit.club \clubsuit; flat \flat; natural \natural; sharp \sharp
  prime \prime; prime.double \prime\prime; prime.triple \prime\prime\prime; prime.rev \backprime
  paren.l (; paren.r ); bracket.l [; bracket.r ]; brace.l \{; brace.r \}; chevron.l \langle; chevron.r \rangle; angle.l \langle; angle.r \rangle; bar.v |; bar.v.double \|; bar.double \|; floor.l \lfloor; floor.r \rfloor; ceil.l \lceil; ceil.r \rceil
  bracket.l.double \llbracket; bracket.r.double \rrbracket; bracket.l.stroked \llbracket; bracket.r.stroked \rrbracket
  thin \,; med \:; thick \;; quad \quad; wide \qquad; space ~; space.nobreak ~; space.quad \quad; space.thin \,; zwj {}; zwnj {}; wj {}
  dif \mathrm{d}; Dif \mathrm{D}
  arccos \arccos; arcsin \arcsin; arctan \arctan; arg \arg; cos \cos; cosh \cosh; cot \cot; coth \coth; csc \csc; csch \operatorname{csch}; ctg \operatorname{ctg}; deg \deg; det \det; dim \dim; exp \exp; gcd \gcd; hom \hom; id \operatorname{id}; im \operatorname{im}
  inf \inf; ker \ker; lcm \operatorname{lcm}; lg \lg; lim \lim; liminf \liminf; limsup \limsup; ln \ln; log \log; max \max; min \min; mod \bmod; Pr \Pr; sec \sec; sech \operatorname{sech}; sin \sin; sinc \operatorname{sinc}; sinh \sinh; sup \sup; tan \tan; tanh \tanh; tg \operatorname{tg}; tr \operatorname{tr}
`);

for (const c of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") OTHERS[c + c] = `\\mathbb{${c}}`;

// KaTeX に命令がない記号. 文字のまま渡し, 閲覧側のフォントで表示する.
const RAW_RELATIONS = table(`
  arrow.r.curve ⤷; arrow.r.turn ⮎; arrow.r.dotted ⤑; arrow.r.double.bar ⤇; arrow.r.double.long.bar ⟾; arrow.r.double.struck ⤃; arrow.r.filled ➡; arrow.r.quad ⭆; arrow.r.stop ⇥
  arrow.r.stroked ⇨; arrow.r.struck ⇸; arrow.r.dstruck ⇻; arrow.r.tail.struck ⤔; arrow.r.tail.dstruck ⤕; arrow.r.twohead.bar ⤅; arrow.r.twohead.struck ⤀; arrow.r.twohead.dstruck ⤁; arrow.r.twohead.tail ⤖
  arrow.r.twohead.tail.struck ⤗; arrow.r.twohead.tail.dstruck ⤘; arrow.r.open ⇾; arrow.l.curve ⤶; arrow.l.turn ⮌; arrow.l.dotted ⬸; arrow.l.double.bar ⤆; arrow.l.double.long.bar ⟽; arrow.l.double.struck ⤂
  arrow.l.filled ⬅; arrow.l.long.bar ⟻; arrow.l.long.squiggly ⬳; arrow.l.quad ⭅; arrow.l.squiggly ⇜; arrow.l.stop ⇤; arrow.l.stroked ⇦; arrow.l.struck ⇷; arrow.l.dstruck ⇺
  arrow.l.tail.struck ⬹; arrow.l.tail.dstruck ⬺; arrow.l.twohead.bar ⬶; arrow.l.twohead.struck ⬴; arrow.l.twohead.dstruck ⬵; arrow.l.twohead.tail ⬻; arrow.l.twohead.tail.struck ⬼; arrow.l.twohead.tail.dstruck ⬽; arrow.l.open ⇽
  arrow.l.wave ↜; arrow.t.bar ↥; arrow.t.curve ⤴; arrow.t.turn ⮍; arrow.t.dashed ⇡; arrow.t.filled ⬆; arrow.t.quad ⟰; arrow.t.stop ⤒; arrow.t.stroked ⇧
  arrow.t.struck ⤉; arrow.t.dstruck ⇞; arrow.t.triple ⤊; arrow.t.twohead ↟; arrow.b.bar ↧; arrow.b.curve ⤵; arrow.b.turn ⮏; arrow.b.dashed ⇣; arrow.b.filled ⬇
  arrow.b.quad ⟱; arrow.b.stop ⤓; arrow.b.stroked ⇩; arrow.b.struck ⤈; arrow.b.dstruck ⇟; arrow.b.triple ⤋; arrow.b.twohead ↡; arrow.l.r.double.struck ⤄; arrow.l.r.filled ⬌
  arrow.l.r.stroked ⬄; arrow.l.r.struck ⇹; arrow.l.r.dstruck ⇼; arrow.l.r.open ⇿; arrow.t.b.filled ⬍; arrow.t.b.stroked ⇳; arrow.tr.double ⇗; arrow.tr.filled ⬈; arrow.tr.hook ⤤
  arrow.tr.stroked ⬀; arrow.br.double ⇘; arrow.br.filled ⬊; arrow.br.hook ⤥; arrow.br.stroked ⬂; arrow.tl.double ⇖; arrow.tl.filled ⬉; arrow.tl.hook ⤣; arrow.tl.stroked ⬁
  arrow.bl.double ⇙; arrow.bl.filled ⬋; arrow.bl.hook ⤦; arrow.bl.stroked ⬃; arrow.tl.br ⤡; arrow.tr.bl ⤢; arrow.ccw.half ↶; arrow.cw.half ↷; arrow.zigzag ↯
  arrows.lr.stop ↹; arrows.tb ⇅; arrows.bt ⇵; arrows.rrr ⇶; arrows.lll ⬱
  harpoon.rt.bar ⥛; harpoon.rt.stop ⥓; harpoon.rb.bar ⥟; harpoon.rb.stop ⥗; harpoon.lt.bar ⥚; harpoon.lt.stop ⥒; harpoon.lb.bar ⥞; harpoon.lb.stop ⥖; harpoon.tl ↿
  harpoon.tl.bar ⥠; harpoon.tl.stop ⥘; harpoon.tr ↾; harpoon.tr.bar ⥜; harpoon.tr.stop ⥔; harpoon.bl ⇃; harpoon.bl.bar ⥡; harpoon.bl.stop ⥙; harpoon.br ⇂
  harpoon.br.bar ⥝; harpoon.br.stop ⥕; harpoon.lt.rt ⥎; harpoon.lb.rb ⥐; harpoon.lb.rt ⥋; harpoon.lt.rb ⥊; harpoon.tl.bl ⥑; harpoon.tr.br ⥏; harpoon.tl.br ⥍
  harpoon.tr.bl ⥌
  harpoons.rtrb ⥤; harpoons.blbr ⥥; harpoons.bltr ⥯; harpoons.lbrb ⥧; harpoons.ltlb ⥢; harpoons.ltrt ⥦; harpoons.rblb ⥩; harpoons.rtlt ⥨; harpoons.tlbr ⥮
  harpoons.tltr ⥣
  lt.o ⧀; lt.circle ⧀; lt.dot ⋖; lt.eq.gt ⋚; lt.equiv ≦; lt.gt.not ≸; lt.napprox ⪉; lt.nequiv ≨; lt.ntilde ⋦
  lt.small ﹤; lt.tilde.not ≴; lt.triple.nested ⫷
  gt.o ⧁; gt.circle ⧁; gt.dot ⋗; gt.eq.lt ⋛; gt.equiv ≧; gt.lt.not ≹; gt.napprox ⪊; gt.nequiv ≩; gt.ntilde ⋧
  gt.small ﹥; gt.tilde.not ≵; gt.triple.nested ⫸
  eq.star ≛; eq.o ⊜; eq.circle ⊜; eq.dots ≑; eq.dots.down ≒; eq.dots.up ≓; eq.delta ≜; eq.equi ≚; eq.gt ⋝
  eq.lt ⋜; eq.m ≞; eq.prec ⋞; eq.quest ≟; eq.small ﹦; eq.succ ⋟; eq.quad ≣
  subset.dot ⪽; subset.eq.sq.not ⋢; subset.sq.neq ⋤
  supset.dot ⪾; supset.eq.sq.not ⋣; supset.sq.neq ⋥
  prec.approx ⪷; prec.curly.eq.not ⋠; prec.double ⪻; prec.equiv ⪳; prec.napprox ⪹; prec.neq ⪱; prec.nequiv ⪵; prec.ntilde ⋨
  succ.approx ⪸; succ.curly.eq.not ⋡; succ.double ⪼; succ.equiv ⪴; succ.napprox ⪺; succ.neq ⪲; succ.nequiv ⪶; succ.ntilde ⋩
  tilde.dot ⩪; tilde.eq.rev ⋍; tilde.nequiv ≆; tilde.rev.equiv ≌; tilde.triple ≋
  tack.r.long ⟝; tack.r.short ⊦; tack.l.long ⟞; tack.l.short ⫞; tack.l.double ⫤; tack.t.big ⟘; tack.t.double ⫫; tack.t.short ⫠; tack.b.big ⟙
  tack.b.double ⫪; tack.b.short ⫟; tack.l.r ⟛
  in.rev.small ∍
  parallel.struck ⫲; parallel.o ⦷; parallel.circle ⦷; parallel.eq ⋕; parallel.equiv ⩨; parallel.slanted.eq ⧣; parallel.slanted.eq.tilde ⧤; parallel.slanted.equiv ⧥; parallel.tilde ⫳
  asymp.not ≭
  multimap.double ⧟
  lat ⪫; lat.eq ⪭
  smt ⪪; smt.eq ⪬
  perp.o ⦹; perp.circle ⦹
  divides.not.rev ⫮; divides.struck ⟊
  colon.currency ₡; colon.double ∷; colon.tri ⁝; colon.tri.op ⫶
`);
const RAW_OTHERS = table(`
  beta.alt ϐ
  kai ϗ
  Kai Ϗ
  Digamma Ϝ
  iota.inv ℩
  epsilon.alt.rev ϶
  Omega.inv ℧
  Theta.alt ϴ
  plus.o.l ⨭; plus.o.r ⨮; plus.o.arrow ⟴; plus.circle.arrow ⟴; plus.double ⧺; plus.small ﹢; plus.triangle ⨹; plus.triple ⧻
  minus.dot ∸; minus.tilde ≂; minus.triangle ⨺
  times.big ⨉; times.o.l ⨴; times.o.r ⨵; times.o.hat ⨶; times.triangle ⨻
  div.o ⨸; div.slanted.o ⦼; div.circle ⨸
  dot.basic .; dot.double ¨; dot.triple ⃛; dot.quad ⃜
  union.arrow ⊌; union.minus ⩁; union.or ⩅; union.sq.double ⩏
  inter.and ⩄; inter.dot ⩀; inter.sq.big ⨅; inter.sq.double ⩎
  sect.and ⩄; sect.dot ⩀; sect.sq.big ⨅; sect.sq.double ⩎
  integral.arrow.hook ⨗; integral.ccw ⨑; integral.cont.ccw ∳; integral.cont.cw ∲; integral.cw ∱; integral.dash ⨍; integral.dash.double ⨎; integral.quad ⨌; integral.inter ⨙
  integral.sect ⨙; integral.slash ⨏; integral.square ⨖; integral.times ⨘; integral.union ⨚
  sum.integral ⨋
  emptyset.arrow.r ⦳; emptyset.arrow.l ⦴; emptyset.bar ⦱; emptyset.circle ⦲; emptyset.rev ⦰
  nothing.arrow.r ⦳; nothing.arrow.l ⦴; nothing.bar ⦱; nothing.circle ⦲; nothing.rev ⦰
  square.stroked.tiny ▫; square.stroked.small ◽; square.stroked.medium ◻; square.stroked.big ⬜; square.stroked.dotted ⬚; square.stroked.rounded ▢; square.filled.tiny ▪; square.filled.small ◾; square.filled.medium ◼
  square.filled.big ⬛
  triangle.stroked.bl ◺; triangle.stroked.br ◿; triangle.stroked.tl ◸; triangle.stroked.tr ◹; triangle.stroked.small.t ▵; triangle.stroked.small.b ▿; triangle.stroked.small.r ▹; triangle.stroked.small.l ◃; triangle.stroked.rounded 🛆
  triangle.stroked.nested ⟁; triangle.stroked.dot ◬; triangle.filled.bl ◣; triangle.filled.br ◢; triangle.filled.tl ◤; triangle.filled.tr ◥; triangle.filled.small.t ▴; triangle.filled.small.b ▾; triangle.filled.small.r ▸
  triangle.filled.small.l ◂
  diamond.stroked.medium ⬦; diamond.stroked.dot ⟐; diamond.filled ◆; diamond.filled.medium ⬥; diamond.filled.small ⬩
  circle.stroked.tiny ∘; circle.stroked.small ⚬; circle.stroked.big ◯; circle.filled ●; circle.filled.tiny ⦁; circle.filled.big ⬤; circle.dotted ◌; circle.nested ⊚
  lozenge.stroked.small ⬫; lozenge.stroked.medium ⬨; lozenge.filled.small ⬪; lozenge.filled.medium ⬧
  angle.l.curly ⧼; angle.l.dot ⦑; angle.l.double ⟪; angle.r.curly ⧽; angle.r.dot ⦒; angle.r.double ⟫; angle.acute ⦟; angle.arc.rev ⦛; angle.azimuth ⍼
  angle.obtuse ⦦; angle.oblique ⦦; angle.rev ⦣; angle.right ∟; angle.right.rev ⯾; angle.right.arc ⊾; angle.right.dot ⦝; angle.right.square ⦜; angle.right.sq ⦜
  angle.s ⦞; angle.spatial ⟀; angle.spheric.rev ⦠; angle.spheric.t ⦡; angle.spheric.top ⦡
  chevron.l.curly ⧼; chevron.l.dot ⦑; chevron.l.closed ⦉; chevron.l.double ⟪; chevron.r.curly ⧽; chevron.r.dot ⦒; chevron.r.closed ⦊; chevron.r.double ⟫
  paren.l.flat ⟮; paren.l.closed ⦇; paren.l.stroked ⦅; paren.l.double ⦅; paren.r.flat ⟯; paren.r.closed ⦈; paren.r.stroked ⦆; paren.r.double ⦆; paren.t ⏜
  paren.b ⏝
  bracket.l.tick.t ⦍; bracket.l.tick.b ⦏; bracket.r.tick.t ⦐; bracket.r.tick.b ⦎; bracket.t ⎴; bracket.b ⎵
  brace.l.stroked ⦃; brace.l.double ⦃; brace.r.stroked ⦄; brace.r.double ⦄; brace.t ⏞; brace.b ⏟
  shell.l ❲; shell.l.stroked ⟬; shell.l.filled ⦗; shell.l.double ⟬; shell.r ❳; shell.r.stroked ⟭; shell.r.filled ⦘; shell.r.double ⟭; shell.t ⏠
  shell.b ⏡
  bag.l ⟅; bag.r ⟆
  fence.l ⧘; fence.l.double ⧚; fence.r ⧙; fence.r.double ⧛; fence.dotted ⦙
  or.dot ⟇; or.double ⩔
  and.dot ⟑; and.double ⩓
  join ⨝; join.r ⟖; join.l ⟕; join.l.r ⟗
  interleave ⫴; interleave.big ⫼; interleave.struck ⫵
  bar.v.triple ⦀; bar.v.broken ¦; bar.v.o ⦶; bar.v.circle ⦶; bar.h ―
  slash.o ⊘; slash.double ⫽; slash.triple ⫻; slash.big ⧸
  ast.basic *; ast.low ⁎; ast.double ⁑; ast.triple ⁂; ast.small ﹡; ast.square ⧆
  penta.stroked ⬠; penta.filled ⬟
  hexa.stroked ⬡; hexa.filled ⬢
  rect.stroked.h ▭; rect.stroked.v ▯; rect.filled.h ▬; rect.filled.v ▮
  ellipse.stroked.h ⬭; ellipse.stroked.v ⬯; ellipse.filled.h ⬬; ellipse.filled.v ⬮
  parallelogram.stroked ▱; parallelogram.filled ▰
  crossmark ✗; crossmark.heavy ✘
  checkmark.light 🗸; checkmark.heavy ✔
  backslash.o ⦸; backslash.circle ⦸; backslash.not ⧷
  dagger.triple ⹋; dagger.l ⸶; dagger.r ⸷; dagger.inv ⸸
  suit.club.filled ♣; suit.club.stroked ♧; suit.diamond.filled ♦; suit.diamond.stroked ♢; suit.heart.filled ♥; suit.heart.stroked ♡; suit.spade.filled ♠; suit.spade.stroked ♤
  bullet.op ∙; bullet.o ⦿; bullet.stroked ◦; bullet.stroked.o ⦾; bullet.hole ◘; bullet.hyph ⁃; bullet.tri ‣; bullet.l ⁌; bullet.r ⁍
  die.six ⚅; die.five ⚄; die.four ⚃; die.three ⚂; die.two ⚁; die.one ⚀
  convolve.o ⊛
  pilcrow.rev ⁋
  tiny ⧾
  miny ⧿
  floral ❦; floral.l ☙; floral.r ❧
`);

const key = (name: string) => {
  const [head, ...mods] = name.split(".");
  return [head, ...mods.sort()].join(".");
};
const norm = (t: Record<string, string>) => new Map(Object.entries(t).map(([k, v]) => [key(k), v]));
const REL_MAP = norm({
  ...Object.fromEntries(Object.entries(RAW_RELATIONS).map(([k, c]) => [k, `\\mathrel{${c}}`])),
  ...RELATIONS,
});
const OTHER_MAP = norm({ ...RAW_OTHERS, ...OTHERS });

/** 名前 (arrow.r.long など) を TeX にする. 修飾の順序は問わない. なければ null. */
export function lookupSymbol(name: string): { tex: string; rel: boolean } | null {
  const k = key(name);
  const r = REL_MAP.get(k);
  if (r !== undefined) return { tex: r, rel: true };
  const o = OTHER_MAP.get(k);
  return o === undefined ? null : { tex: o, rel: false };
}

/** 記号の略記 (長いものから順に試す). 値は上の表の名前. */
export const SHORTHANDS: [string, string][] = (
  [
    ["<==>", "arrow.l.r.double.long"], ["<-->", "arrow.l.r.long"], ["|->", "arrow.r.bar"], ["|=>", "arrow.r.double.bar"],
    ["==>", "arrow.r.double.long"], ["<==", "arrow.l.double.long"], ["-->", "arrow.r.long"], ["<--", "arrow.l.long"],
    ["<=>", "arrow.l.r.double"], ["<->", "arrow.l.r"], ["->>", "arrow.r.twohead"], ["<<-", "arrow.l.twohead"],
    [">->", "arrow.r.tail"], ["<-<", "arrow.l.tail"], ["~~>", "arrow.r.long.squiggly"], ["<~~", "arrow.l.long.squiggly"],
    ["::=", "colon.double.eq"], ["<<<", "lt.triple"], [">>>", "gt.triple"], ["...", "dots.h"],
    ["->", "arrow.r"], ["<-", "arrow.l"], ["=>", "arrow.r.double"], ["~>", "arrow.r.squiggly"], ["<~", "arrow.l.squiggly"],
    [":=", "colon.eq"], ["=:", "eq.colon"], ["!=", "eq.not"], ["<=", "lt.eq"], [">=", "gt.eq"], ["<<", "lt.double"], [">>", "gt.double"],
    ["||", "bar.v.double"], ["[|", "bracket.l.stroked"], ["|]", "bracket.r.stroked"],
  ] as [string, string][]
).sort((a, b) => b[0].length - a[0].length);

/** 上に添字が付いたときに伸ばす矢印. */
export const STRETCHY: Record<string, string> = {
  "\\to": "\\xrightarrow", "\\longrightarrow": "\\xrightarrow", "\\leftarrow": "\\xleftarrow", "\\longleftarrow": "\\xleftarrow",
  "\\mapsto": "\\xmapsto", "\\longmapsto": "\\xmapsto", "\\hookrightarrow": "\\xhookrightarrow", "\\hookleftarrow": "\\xhookleftarrow",
  "\\twoheadrightarrow": "\\xtwoheadrightarrow", "\\twoheadleftarrow": "\\xtwoheadleftarrow",
  "\\Rightarrow": "\\xRightarrow", "\\Longrightarrow": "\\xRightarrow", "\\Leftarrow": "\\xLeftarrow", "\\Longleftarrow": "\\xLeftarrow",
  "\\leftrightarrow": "\\xleftrightarrow", "\\longleftrightarrow": "\\xleftrightarrow",
};

/** 一つの引数に掛かる飾りと書体. */
export const UNARY: Record<string, string> = {
  hat: "\\hat", tilde: "\\tilde", macron: "\\bar", dash: "\\bar", breve: "\\breve", caron: "\\check", acute: "\\acute", grave: "\\grave",
  dot: "\\dot", "dot.double": "\\ddot", diaer: "\\ddot", "dot.triple": "\\dddot", circle: "\\mathring", arrow: "\\vec", "arrow.r": "\\vec", "arrow.l": "\\overleftarrow",
  "arrow.l.r": "\\overleftrightarrow", harpoon: "\\overrightharpoon", "harpoon.lt": "\\overleftharpoon",
  overline: "\\overline", underline: "\\underline", overparen: "\\overgroup", underparen: "\\undergroup", cancel: "\\cancel",
  bb: "\\mathbb", cal: "\\mathcal", scr: "\\mathscr", frak: "\\mathfrak", bold: "\\boldsymbol", upright: "\\mathrm", italic: "\\mathit",
  sans: "\\mathsf", mono: "\\mathtt", serif: "",
};
/** 一文字より長いときに伸びる形に替える飾り. */
export const WIDE: Record<string, string> = {
  "\\hat": "\\widehat", "\\tilde": "\\widetilde", "\\check": "\\widecheck", "\\bar": "\\overline", "\\vec": "\\overrightarrow",
};

/** そのままでは KaTeX が描けない文字. */
export const CHARS: Record<string, string> = {
  "~": "\\sim", "%": "\\%", "{": "\\{", "}": "\\}", "#": "\\#", $: "\\$", _: "\\_", "&": "\\&", "\\": "\\backslash", "^": "\\text{\\textasciicircum}",
  "∅": "\\varnothing", "∥": "\\parallel", "‖": "\\|", "⊥": "\\bot", "⊤": "\\top", "′": "\\prime", "″": "\\prime\\prime", "∎": "\\blacksquare",
  "⟶": "\\longrightarrow", "−": "-", "⊄": "\\not\\subset", "≢": "\\not\\equiv", "∄": "\\nexists", "⊲": "\\vartriangleleft", "⊴": "\\trianglelefteq",
  "↪": "\\hookrightarrow", "↩": "\\hookleftarrow", "⇝": "\\rightsquigarrow", "↝": "\\rightsquigarrow", "ϰ": "\\varkappa", "∆": "\\Delta",
};

/** 変換の結果に現れる命令. 原稿の #let が同じ名前でも, KaTeX のマクロとしては上書きしない. */
export const EMITTED = new Set(
  (
    [RELATIONS, OTHERS, STRETCHY, UNARY, WIDE, CHARS].flatMap((t) => Object.values(t)).join(" ") +
    String.raw` \left \right \text \frac \binom \sqrt \begin \end \overset \underset \operatorname \mathbf \quad \hspace \limits \nolimits \phantom
      \overbrace \underbrace \overbracket \underbracket \displaystyle \textstyle \scriptstyle \scriptscriptstyle \mathop \mathord \mathrel \mathbin \mid \sideset \over \def \let \newcommand`
  ).match(/\\[A-Za-z]+/g),
);
