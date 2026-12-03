// MiniCode — additional language grammars (table-driven, lazy).
// Each entry is built on demand so importing the module does not compile
// every regex; ids and aliases are known up front.

import type { LanguageGrammar, TokenScope } from "./types.js";

type Rule = [TokenScope, RegExp];

const kw = (words: string[]): RegExp =>
  new RegExp(`\\b(?:${words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`);
const fn = (): Rule => ["function", /\b[a-zA-Z_$][\w$]*(?=\s*\()/];
const num = (): Rule[] => [
  ["number", /\b0[xX][0-9a-fA-F_]+\b/],
  ["number", /\b0[bB][01_]+\b/],
  ["number", /\b\d[\d_]*(?:\.[\d_]+)?(?:[eE][+-]?\d+)?\b/],
];
const cComments: Rule[] = [["comment", /\/\/[^\n]*/], ["comment", /\/\*[\s\S]*?\*\//]];
const hashComment: Rule[] = [["comment", /#[^\n]*/]];
const dashComment: Rule[] = [["comment", /--[^\n]*/]];
const semiComment: Rule[] = [["comment", /;[^\n]*/]];
const pctComment: Rule[] = [["comment", /%[^\n]*/]];
const cStrings: Rule[] = [
  ["string", /"(?:\\.|[^"\\\n])*"/],
  ["string", /'(?:\\.|[^'\\\n])*'/],
];
const backtickStrings: Rule[] = [["string", /`(?:\\.|[^`\\])*`/]];
const ops = (chars = "+-*/%=<>!&|^~?:"): Rule => ["operator", new RegExp(`[${chars.replace(/[-[\]{}()*+?.\\^$|]/g, "\\$&")}]+`)];
const punct = (): Rule => ["punctuation", /[{}()[\];,.:]/];
const typeish = (): Rule => ["type", /\b[A-Z][A-Za-z0-9_]*\b/];
const decorator = (): Rule => ["meta", /@[A-Za-z_][\w.]*/];
const macro = (): Rule => ["macro", /^\s*#[A-Za-z_][\w]*/m];
const annotation = (): Rule => ["meta", /@[A-Za-z_][\w.]*/];
const label = (): Rule => ["symbol", /^\s*[A-Za-z_][\w]*:/m];
const shebang = (): Rule => ["meta", /^#![^\n]*/];

interface ClikeOpts {
  aliases?: string[];
  types?: string[];
  builtins?: string[];
  comments?: "c" | "hash" | "dash" | "semi" | "pct" | "none";
  strings?: "c" | "c+backtick" | "single" | "none";
  preprocessor?: boolean;
  decorators?: boolean;
  extra?: Rule[];
}

function clike(id: string, keywords: string[], o: ClikeOpts = {}): LanguageGrammar {
  const comments = o.comments === "hash" ? hashComment : o.comments === "dash" ? dashComment
    : o.comments === "semi" ? semiComment : o.comments === "pct" ? pctComment
    : o.comments === "none" ? [] : cComments;
  const strings = o.strings === "none" ? []
    : o.strings === "single" ? [["string", /'(?:\\.|[^'\\\n])*'/] as Rule]
    : o.strings === "c+backtick" ? [...cStrings, ...backtickStrings]
    : cStrings;
  const rules: Rule[] = [
    ...comments,
    ...strings,
    ...num(),
    ["keyword", kw(keywords)],
    ...(o.types ? [["type", kw(o.types)] as Rule] : []),
    ...(o.builtins ? [["function", kw(o.builtins)] as Rule] : []),
    fn(),
    ...(o.types ? [typeish()] : []),
    ...(o.decorators ? [decorator()] : []),
    ...(o.preprocessor ? [macro()] : []),
    ops(),
    punct(),
    ...(o.extra ?? []),
  ];
  return { id, ...(o.aliases ? { aliases: o.aliases } : {}), rules: rules.map(([scope, pattern]) => ({ scope, pattern })) };
}

interface FuncOpts {
  aliases?: string[];
  comments?: "c" | "hash" | "dash" | "semi" | "pct" | "none";
  builtins?: string[];
  symbols?: boolean;
  strings?: boolean;
  extra?: Rule[];
}

/** Lisp/ML-family: symbol-heavy, no operators to speak of. */
function functional(id: string, keywords: string[], o: FuncOpts = {}): LanguageGrammar {
  const comments = o.comments === "c" ? cComments : o.comments === "hash" ? hashComment
    : o.comments === "dash" ? dashComment : o.comments === "none" ? [] : semiComment;
  const rules: Rule[] = [
    ...comments,
    ...(o.strings === false ? [] : cStrings),
    ...num(),
    ["keyword", kw(keywords)],
    ...(o.builtins ? [["function", kw(o.builtins)] as Rule] : []),
    ...(o.symbols === false ? [] : [["symbol", /'[A-Za-z_+\-*/<>=!?][\w+\-*/<>=!?]*/] as Rule]),
    ["punctuation", /[()[\]{}',]/],
    ...(o.extra ?? []),
  ];
  return { id, ...(o.aliases ? { aliases: o.aliases } : {}), rules: rules.map(([scope, pattern]) => ({ scope, pattern })) };
}

/** Key/value configuration and data formats. */
function config(id: string, o: { aliases?: string[]; comments?: Rule[]; extra?: Rule[] } = {}): LanguageGrammar {
  const rules: Rule[] = [
    ...(o.comments ?? hashComment),
    ...cStrings,
    ["section", /^\s*\[[^\]\n]+\]/m],
    ["key", /^\s*[A-Za-z_][\w.-]*(?=\s*[:=])/m],
    ["number", /\b\d+(?:\.\d+)?\b/],
    ["constant", /\b(?:true|false|null|yes|no|on|off)\b/i],
    ["operator", /[:=]/],
    ...(o.extra ?? []),
  ];
  return { id, ...(o.aliases ? { aliases: o.aliases } : {}), rules: rules.map(([scope, pattern]) => ({ scope, pattern })) };
}

/** Tag-based markup (HTML/XML family and templating). */
function markup(id: string, o: { aliases?: string[]; comments?: Rule[]; extra?: Rule[] } = {}): LanguageGrammar {
  const rules: Rule[] = [
    ...(o.comments ?? [["comment", /<!--[\s\S]*?-->/]]),
    ["tag", /<\/?[A-Za-z][\w:-]*/],
    ["tag", /\/?>/],
    ["attribute", /[A-Za-z_:][\w:.-]*(?=\s*=)/],
    ["string", /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/],
    ["operator", /=/],
    ...(o.extra ?? []),
  ];
  return { id, ...(o.aliases ? { aliases: o.aliases } : {}), rules: rules.map(([scope, pattern]) => ({ scope, pattern })) };
}

/** Shell-family scripts. */
function shellLike(id: string, keywords: string[], o: { aliases?: string[]; builtins?: string[]; extra?: Rule[] } = {}): LanguageGrammar {
  const rules: Rule[] = [
    shebang(),
    ...hashComment,
    ["string", /"(?:\\.|[^"\\])*"/],
    ["string", /'[^']*'/],
    ["variable", /\$\{[^}]*\}|\$[A-Za-z_]\w*|\$[0-9@*#?$!]/],
    ["keyword", kw(keywords)],
    ...(o.builtins ? [["function", kw(o.builtins)] as Rule] : []),
    ["operator", /\|\||&&|[|&;<>]+|=/],
    ...num(),
    ...(o.extra ?? []),
  ];
  return { id, ...(o.aliases ? { aliases: o.aliases } : {}), rules: rules.map(([scope, pattern]) => ({ scope, pattern })) };
}

export interface LanguageEntry {
  id: string;
  aliases?: string[];
  build: () => LanguageGrammar;
}

const entry = (id: string, build: () => LanguageGrammar, aliases?: string[]): LanguageEntry =>
  ({ id, ...(aliases ? { aliases } : {}), build });

export const LANGUAGE_TABLE: LanguageEntry[] = [
  // ---- C family ----
  entry("csharp", () => clike("csharp", ["abstract","as","base","bool","break","byte","case","catch","char","checked","class","const","continue","decimal","default","delegate","do","double","else","enum","event","explicit","extern","false","finally","fixed","float","for","foreach","goto","if","implicit","in","int","interface","internal","is","lock","long","namespace","new","null","object","operator","out","override","params","private","protected","public","readonly","ref","return","sbyte","sealed","short","sizeof","stackalloc","static","string","struct","switch","this","throw","true","try","typeof","uint","ulong","unchecked","unsafe","ushort","using","var","virtual","void","volatile","while","async","await","yield","record","init","get","set","where","when"], { aliases: ["cs", "c#"], preprocessor: true, decorators: true, types: ["List","Dictionary","Task","IEnumerable","String","Int32","Boolean","Exception"] })),
  entry("objectivec", () => clike("objectivec", ["auto","break","case","char","const","continue","default","do","double","else","enum","extern","float","for","goto","if","inline","int","long","register","restrict","return","short","signed","sizeof","static","struct","switch","typedef","union","unsigned","void","volatile","while","BOOL","YES","NO","nil","self","super","id","Class","SEL","IMP","@interface","@implementation","@end","@property","@synthesize","@selector","@protocol","@category","@autoreleasepool","@try","@catch","@finally","@throw","@optional","@required","@dynamic","@encode","@import"], { aliases: ["objc", "objective-c"], preprocessor: true, extra: [["keyword", /@(?:interface|implementation|end|property|synthesize|selector|protocol|category|autoreleasepool|try|catch|finally|throw|optional|required|dynamic|encode|import)\b/], ["string", /@"(?:[^"\\]|\\.)*"/]] })),
  entry("dart", () => clike("dart", ["abstract","as","assert","async","await","break","case","catch","class","const","continue","covariant","default","deferred","do","dynamic","else","enum","export","extends","extension","external","factory","false","final","finally","for","get","hide","if","implements","import","in","interface","is","late","library","mixin","new","null","on","operator","part","required","rethrow","return","set","show","static","super","switch","sync","this","throw","true","try","typedef","var","void","while","with","yield"], { aliases: ["dartlang"], decorators: true, strings: "c+backtick", types: ["Future","Stream","List","Map","Set","String","int","double","bool","Object"] })),
  entry("groovy", () => clike("groovy", ["as","assert","break","case","catch","class","const","continue","def","default","do","else","enum","extends","false","finally","for","goto","if","implements","import","in","instanceof","interface","new","null","package","return","super","switch","this","throw","throws","trait","true","try","while","public","protected","private","static","final","abstract","synchronized","volatile","transient","native","strictfp","void","boolean","byte","char","short","int","long","float","double"], { aliases: ["gradle"], strings: "c+backtick", decorators: true })),
  entry("d", () => clike("d", ["alias","align","asm","assert","auto","body","bool","break","byte","case","cast","catch","cdouble","cent","cfloat","char","class","const","continue","creal","dchar","debug","default","delegate","delete","deprecated","do","double","else","enum","export","extern","false","final","finally","float","for","foreach","foreach_reverse","function","goto","idouble","if","ifloat","immutable","import","in","inout","int","interface","invariant","ireal","is","lazy","long","macro","mixin","module","new","nothrow","null","out","override","package","pragma","private","protected","public","pure","real","ref","return","scope","shared","short","static","struct","super","switch","synchronized","template","this","throw","true","try","typedef","typeid","typeof","ubyte","ucent","uint","ulong","union","unittest","ushort","version","void","volatile","wchar","while","with"], { preprocessor: true })),
  entry("zig", () => clike("zig", ["align","allowzero","and","anyframe","anytype","asm","async","await","break","catch","comptime","const","continue","defer","else","enum","errdefer","error","export","extern","fn","for","if","inline","noalias","nosuspend","or","orelse","packed","pub","resume","return","linksection","struct","suspend","switch","test","threadlocal","try","union","unreachable","usingnamespace","var","volatile","while","i8","i16","i32","i64","u8","u16","u32","u64","usize","isize","f16","f32","f64","bool","void","type","noreturn"], { aliases: ["ziglang"] })),
  entry("nim", () => clike("nim", ["addr","and","as","asm","bind","block","break","case","cast","concept","const","continue","converter","defer","discard","distinct","div","do","elif","else","end","enum","except","export","finally","for","from","func","if","import","in","include","interface","is","isnot","iterator","let","macro","method","mixin","mod","nil","not","notin","object","of","or","out","proc","ptr","raise","ref","return","shl","shr","static","template","try","tuple","type","using","var","when","while","xor","yield"], { aliases: ["nimrod"], comments: "hash", strings: "c+backtick" })),
  entry("crystal", () => clike("crystal", ["abstract","alias","as","asm","begin","break","case","class","def","do","else","elsif","end","ensure","enum","extend","false","for","fun","if","include","instance_sizeof","is_a?","lib","macro","module","next","nil","of","out","pointerof","private","protected","require","rescue","return","select","self","sizeof","struct","super","then","true","type","typeof","uninitialized","union","unless","until","when","while","with","yield"], { aliases: ["cr"], comments: "hash" })),
  entry("solidity", () => clike("solidity", ["abstract","after","alias","apply","auto","break","case","catch","constant","continue","contract","default","delete","do","else","emit","enum","event","external","false","final","for","function","if","immutable","import","in","indexed","interface","internal","is","library","mapping","memory","modifier","new","null","of","override","payable","pragma","private","public","pure","return","returns","revert","require","storage","struct","super","this","throw","true","try","type","using","view","virtual","while","address","bool","bytes","int","string","uint","wei","ether","gwei","seconds","minutes","hours","days"], { aliases: ["sol"], comments: "c" })),
  entry("verilog", () => clike("verilog", ["always","and","assign","automatic","begin","buf","case","casex","casez","cell","cmos","config","deassign","default","defparam","design","disable","edge","else","end","endcase","endconfig","endfunction","endgenerate","endmodule","endprimitive","endspecify","endtable","endtask","event","for","force","forever","fork","function","generate","genvar","highz","if","ifnone","incdir","include","initial","inout","input","instance","integer","join","large","liblist","library","localparam","macromodule","medium","module","nand","negedge","nmos","nor","not","or","output","parameter","pmos","posedge","primitive","pull","pulldown","pullup","real","realtime","reg","release","repeat","rnmos","rpmos","rtran","rtranif0","rtranif1","scalared","signed","small","specify","specparam","strong","supply0","supply1","table","task","time","tran","tranif0","tranif1","tri","tri0","tri1","triand","trior","trireg","unsigned","use","vectored","wait","wand","weak","while","wire","wor","xnor","xor"], { aliases: ["v"], strings: "c", extra: [["number", /\b\d+'[bBhHdDoO][0-9a-fA-FxXzZ_]+\b/]] })),
  entry("vhdl", () => clike("vhdl", ["abs","access","after","alias","all","and","architecture","array","assert","attribute","begin","block","body","buffer","bus","case","component","configuration","constant","disconnect","downto","else","elsif","end","entity","exit","file","for","function","generate","generic","group","guarded","if","impure","in","inertial","inout","is","label","library","linkage","literal","loop","map","mod","nand","new","next","nor","not","null","of","on","open","or","others","out","package","port","postponed","procedure","process","pure","range","record","register","reject","rem","report","return","rol","ror","select","severity","signal","shared","sla","sll","sra","srl","subtype","then","to","transport","type","unaffected","units","until","use","variable","wait","when","while","with","xnor","xor"], { comments: "dash", strings: "c", extra: [["number", /\b\d+#[\da-fA-F_]+#|\b\d+\.\d+\b/]] })),
  entry("fortran", () => clike("fortran", ["allocatable","allocate","assign","associate","block","call","case","class","close","common","contains","continue","cycle","data","deallocate","deferred","dimension","do","else","elseif","elsewhere","end","enddo","endif","entry","enum","equivalence","exit","extends","external","final","forall","format","function","generic","goto","if","implicit","import","include","inout","intent","interface","intrinsic","is","kind","module","namelist","nullify","only","open","operator","optional","parameter","pass","pause","pointer","print","private","procedure","program","protected","public","pure","read","recursive","result","return","rewind","save","select","sequence","stop","subroutine","target","then","type","use","value","volatile","where","while","write","integer","real","complex","logical","character","double"], { aliases: ["f90", "f95", "f03"], comments: "none", strings: "c", extra: [["comment", /![^\n]*/], ["number", /\b\d+\.\d*(?:[eEdD][+-]?\d+)?\b/]] })),
  entry("pascal", () => clike("pascal", ["and","array","as","asm","begin","case","class","const","constructor","destructor","div","do","downto","else","end","except","exports","file","finalization","finally","for","function","goto","if","implementation","in","inherited","initialization","inline","interface","is","label","library","mod","nil","not","object","of","on","or","out","override","packed","private","procedure","program","property","protected","public","published","raise","read","record","register","reintroduce","repeat","requires","resourcestring","set","shl","shr","static","string","then","threadvar","to","try","type","unit","until","uses","var","virtual","while","with","xor"], { aliases: ["delphi", "objectpascal"], comments: "none", strings: "single", extra: [["comment", /\{[^}]*\}|\(\*[\s\S]*?\*\)/], ["number", /\b\$[0-9a-fA-F]+\b/]] })),
  entry("ada", () => clike("ada", ["abort","abs","abstract","accept","access","aliased","all","and","array","at","begin","body","case","constant","declare","delay","delta","digits","do","else","elsif","end","entry","exception","exit","for","function","generic","goto","if","in","interface","is","limited","loop","mod","new","not","null","of","or","others","out","overriding","package","pragma","private","procedure","protected","raise","range","record","rem","renames","requeue","return","reverse","select","separate","some","subtype","synchronized","tagged","task","terminate","then","type","until","use","when","while","with","xor"], { comments: "dash", strings: "c", extra: [["number", /\b\d+(?:#[0-9a-fA-F_]+#)?(?:\.\d+)?(?:[eE][+-]?\d+)?\b/]] })),
  entry("cobol", () => clike("cobol", ["ACCEPT","ADD","ALTER","CALL","CANCEL","CLOSE","COMPUTE","CONTINUE","DELETE","DISPLAY","DIVIDE","ELSE","END","END-IF","END-PERFORM","EVALUATE","EXIT","GOBACK","GO","IF","INITIALIZE","INSPECT","MERGE","MOVE","MULTIPLY","OPEN","PERFORM","READ","RELEASE","RETURN","REWRITE","SEARCH","SET","SORT","START","STOP","STRING","SUBTRACT","UNSTRING","WRITE","DIVISION","SECTION","PIC","VALUE","OCCURS","REDEFINES","WORKING-STORAGE","PROCEDURE","IDENTIFICATION","DATA","ENVIRONMENT","FILE","FD","01","05","10","88"], { comments: "none", strings: "c", extra: [["comment", /^\s*\*[^\n]*/m], ["number", /\b\d+(?:\.\d+)?\b/]] })),
  entry("matlab", () => clike("matlab", ["break","case","catch","classdef","continue","else","elseif","end","for","function","global","if","otherwise","parfor","persistent","return","spmd","switch","try","while","properties","methods","events","enumeration"], { aliases: ["octave"], comments: "pct", strings: "c+backtick", extra: [["number", /\b\d+\.?\d*(?:[eE][+-]?\d+)?[ij]?\b/], ["operator", /'|\.[*/\\^]|[+\-*/\\^=<>~&|]+/]] })),
  entry("gdscript", () => clike("gdscript", ["and","as","assert","await","break","class","class_name","const","continue","elif","else","enum","extends","export","false","for","func","if","in","is","master","match","not","null","onready","or","pass","preload","puppet","remote","return","self","setget","signal","static","super","tool","true","var","void","while","yield"], { aliases: ["gd"], comments: "hash", strings: "c+backtick" })),
  entry("applescript", () => clike("applescript", ["about","above","after","against","and","apart from","around","as","aside from","at","back","before","beginning","behind","below","beneath","beside","between","but","by","considering","contain","contains","continue","copy","div","does","eighth","else","end","equal","equals","error","every","exit","fifth","first","for","fourth","from","front","get","given","global","if","ignoring","in","instead of","into","is","it","its","last","local","me","middle","mod","my","ninth","not","of","on","onto","or","out of","over","prop","property","put","ref","reference","repeat","return","returning","script","second","set","seventh","since","sixth","some","tell","tenth","that","the","then","third","through","thru","timeout","times","to","transaction","try","until","where","while","whose","with","without"], { comments: "dash", strings: "c" })),

  // ---- JVM / .NET extras ----
  entry("visualbasic", () => clike("visualbasic", ["AddHandler","AddressOf","Alias","And","AndAlso","As","Boolean","ByRef","Byte","ByVal","Call","Case","Catch","CBool","CByte","CChar","CDate","CDbl","CDec","Char","CInt","Class","CLng","CObj","Const","Continue","CSByte","CShort","CSng","CStr","CType","CUInt","CULng","CUShort","Date","Decimal","Declare","Default","Delegate","Dim","DirectCast","Do","Double","Each","Else","ElseIf","End","EndIf","Enum","Erase","Error","Event","Exit","False","Finally","For","Friend","Function","Get","GetType","Global","GoTo","Handles","If","Implements","Imports","In","Inherits","Integer","Interface","Is","IsNot","Let","Lib","Like","Long","Loop","Me","Mod","Module","MustInherit","MustOverride","MyBase","MyClass","Namespace","Narrowing","New","Next","Not","Nothing","NotInheritable","NotOverridable","Object","Of","On","Operator","Option","Optional","Or","OrElse","Overloads","Overridable","Overrides","ParamArray","Partial","Private","Property","Protected","Public","RaiseEvent","ReadOnly","ReDim","REM","RemoveHandler","Resume","Return","SByte","Select","Set","Shadows","Shared","Short","Single","Static","Step","Stop","String","Structure","Sub","SyncLock","Then","Throw","To","True","Try","TryCast","TypeOf","UInteger","ULong","UShort","Using","Variant","Wend","When","While","Widening","With","WithEvents","WriteOnly","Xor"], { aliases: ["vb", "vbnet"], comments: "none", strings: "c", extra: [["comment", /'[^\n]*/], ["keyword", /^\s*(?:REM|rem)\s[^\n]*/m]] })),
  entry("fsharp", () => clike("fsharp", ["abstract","and","as","assert","base","begin","class","default","delegate","do","done","downcast","downto","elif","else","end","exception","extern","false","finally","fixed","for","fun","function","global","if","in","inherit","inline","interface","internal","lazy","let","match","member","module","mutable","namespace","new","null","of","open","or","override","private","public","rec","return","select","static","struct","then","to","true","try","type","upcast","use","val","void","when","while","with","yield"], { aliases: ["fs", "f#"], comments: "c", strings: "c+backtick" })),

  // ---- functional / Lisp family ----
  entry("clojure", () => functional("clojure", ["def","defn","defmacro","defmulti","defmethod","defprotocol","defrecord","deftype","definline","let","letfn","binding","fn","if","if-not","when","when-not","cond","condp","case","do","doseq","dotimes","for","loop","recur","try","catch","finally","throw","ns","require","import","use","quote","var","set!","new","and","or","not","->","->>","some->","some->>","as->","cond->","cond->>","thread","comment"], { aliases: ["clj", "cljs", "edn"], comments: "semi", symbols: true })),
  entry("scheme", () => functional("scheme", ["define","lambda","let","let*","letrec","letrec*","if","cond","case","and","or","not","begin","do","delay","quote","quasiquote","unquote","unquote-splicing","set!","else","=>","define-syntax","syntax-rules","let-syntax","letrec-syntax","import","library","export"], { aliases: ["scm", "racket"], comments: "semi", symbols: true })),
  entry("commonlisp", () => functional("commonlisp", ["defun","defmacro","defvar","defparameter","defconstant","defstruct","defclass","defmethod","defgeneric","defpackage","in-package","lambda","let","let*","labels","flet","if","when","unless","cond","case","ecase","typecase","and","or","not","setq","setf","loop","do","dolist","dotimes","prog1","prog2","block","return-from","catch","throw","handler-case","handler-bind","restart-case","declare","declaim","proclaim","quote","function","eval","apply","funcall","nil","t"], { aliases: ["lisp", "cl", "elisp", "emacs-lisp"], comments: "semi", symbols: true, extra: [["comment", /#\|[\s\S]*?\|#/]] })),
  entry("erlang", () => functional("erlang", ["after","and","andalso","band","begin","bnot","bor","bsl","bsr","bxor","case","catch","cond","div","end","fun","if","let","not","of","or","orelse","receive","rem","try","when","xor","module","export","import","behaviour","record","define","include","ifdef","ifndef","else","endif","spec","type","opaque"], { aliases: ["erl"], comments: "pct", symbols: false, strings: true, extra: [["atom", /\b[a-z][\w@]*\b/], ["variable", /\b[A-Z_][\w]*\b/], ["punctuation", /[()[\]{}.,;|:<>-]/]] })),
  entry("elm", () => functional("elm", ["module","import","exposing","as","type","alias","port","if","then","else","case","of","let","in","where","port","effect","command","subscription","program"], { aliases: ["elm-lang"], comments: "dash", symbols: false, strings: true, extra: [["type", /\b[A-Z][\w]*\b/], ["operator", /[+\-*/=<>|&!?:]+/], ["punctuation", /[()[\]{},.]/]] })),
  entry("ocaml", () => functional("ocaml", ["and","as","assert","begin","class","constraint","do","done","downto","else","end","exception","external","false","for","fun","function","functor","if","in","include","inherit","initializer","lazy","let","match","method","module","mutable","new","nonrec","object","of","open","private","rec","sig","struct","then","to","true","try","type","val","virtual","when","while","with"], { aliases: ["ml"], comments: "none", symbols: false, strings: true, extra: [["comment", /\(\*[\s\S]*?\*\)/], ["type", /\b[A-Z][\w']*\b/], ["operator", /[+\-*/=<>|&!@^:]+/], ["punctuation", /[()[\]{};,.]/]] })),
  entry("prolog", () => functional("prolog", ["is","mod","rem","div","abs","sqrt","sin","cos","tan","exp","log","min","max","between","findall","bagof","setof","assert","asserta","assertz","retract","abolish","consult","halt","true","false","fail","not","var","nonvar","atom","number","integer","float","atomic","compound","call","apply","functor","arg","copy_term","length","append","member","reverse","sort","msort","keysort","nth0","nth1","last","sum_list","maplist","foldl","foldr"], { comments: "pct", symbols: false, strings: true, extra: [["variable", /\b[A-Z_][\w]*/], ["atom", /\b[a-z][\w]*/], ["operator", /:-|-->|\?-|=|\\=|==|\+|-|\*|\/|</], ["punctuation", /[()[\]{},.|]/]] })),
  entry("smalltalk", () => functional("smalltalk", ["self","super","thisContext","nil","true","false","ifTrue","ifFalse","ifTrue:ifFalse","ifNil","ifNotNil","whileTrue","whileFalse","timesRepeat","to:","do:","collect:","select:","reject:","inject:into:","yourself","printString","class","new","new:","initialize"], { aliases: ["st"], comments: "none", symbols: false, strings: true, extra: [["comment", /"[^"]*"/], ["symbol", /#[A-Za-z_][\w:]*/], ["keyword", /\b[A-Za-z_]\w*:/], ["variable", /\b[A-Z][\w]*\b/]] })),

  // ---- scripting ----
  entry("tcl", () => shellLike("tcl", ["after","append","array","binary","break","catch","cd","clock","close","concat","continue","eof","error","eval","exec","exit","expr","fconfigure","file","flush","for","foreach","format","gets","global","if","incr","info","join","lappend","lindex","linsert","list","llength","lrange","lreplace","lsearch","lset","lsort","namespace","open","package","proc","puts","pwd","read","regexp","regsub","rename","return","scan","seek","set","socket","source","split","string","subst","switch","tell","time","trace","unset","update","uplevel","upvar","variable","vwait","while"], { aliases: ["tk"], extra: [["punctuation", /[{}()[\];,]/], ["number", /\b\d+(?:\.\d+)?\b/]] })),
  entry("awk", () => shellLike("awk", ["BEGIN","END","if","else","while","for","do","break","continue","delete","exit","function","getline","next","nextfile","print","printf","return","in"], { aliases: ["gawk", "mawk"], builtins: ["length","substr","index","split","sub","gsub","match","sprintf","sin","cos","atan2","exp","log","sqrt","int","rand","srand","tolower","toupper","system","close"], extra: [["variable", /\$\d+|\$\w+|\$\{[^}]+\}/], ["number", /\b\d+(?:\.\d+)?\b/], ["punctuation", /[{}()[\];,]/]] })),
  entry("powershell", () => shellLike("powershell", ["begin","break","catch","class","continue","data","define","do","dynamicparam","else","elseif","end","enum","exit","filter","finally","for","foreach","from","function","if","in","param","process","return","switch","throw","trap","try","until","using","var","while","workflow","parallel","sequence","inlinescript"], { aliases: ["ps1", "pwsh"], builtins: ["Write-Host","Write-Output","Get-ChildItem","Get-Content","Set-Content","Select-Object","Where-Object","ForEach-Object","Sort-Object","Measure-Object","New-Item","Remove-Item","Copy-Item","Move-Item","Test-Path","Join-Path","Invoke-Expression","Invoke-WebRequest","Start-Process","Stop-Process","Get-Process","Get-Service","ConvertTo-Json","ConvertFrom-Json","Import-Module","Export-ModuleMember"], extra: [["variable", /\$\{[^}]*\}|\$[A-Za-z_][\w:]*|\$_\b/], ["operator", /-(?:eq|ne|gt|ge|lt|le|like|notlike|match|notmatch|contains|in|notin|and|or|not|band|bor|bxor|join|split|replace|f)\b|[|;=<>]+/], ["punctuation", /[{}()[\],]/], ["number", /\b\d+(?:\.\d+)?\b/]] })),
  entry("fish", () => shellLike("fish", ["and","begin","break","case","continue","else","end","for","function","if","in","not","or","return","switch","while"], { builtins: ["echo","set","printf","test","count","status","command","builtin","alias","abbr","bind","cd","contains","eval","exec","exit","math","read","source","type","ulimit","umask","wait"], extra: [["punctuation", /[()[\];,]/], ["number", /\b\d+(?:\.\d+)?\b/]] })),
  entry("zsh", () => shellLike("zsh", ["if","then","else","elif","fi","for","while","until","do","done","case","esac","function","select","time","coproc","repeat","foreach","end","in","local","typeset","declare","export","readonly","unset","shift","return","break","continue","exit","eval","exec","source","trap","setopt","unsetopt","autoload","bindkey","compdef","zstyle","zmodload"], { aliases: ["bash", "sh", "ksh"], builtins: ["echo","printf","read","cd","pwd","test","true","false","alias","bg","fg","jobs","kill","umask","wait","type","ulimit","getopts","hash","help","history","let","mapfile","popd","pushd","dirs","disown","enable","builtin","caller","command","compgen","complete","compopt","shopt"], extra: [["punctuation", /[{}()[\];]/], ["number", /\b\d+(?:\.\d+)?\b/]] })),
  entry("batch", () => shellLike("batch", ["if","else","for","in","do","goto","call","exit","set","setlocal","endlocal","echo","rem","pause","shift","start","pushd","popd","title","color","choice","forfiles","errorlevel","exist","defined","equ","neq","lss","leq","gtr","geq"], { aliases: ["bat", "cmd"], extra: [["variable", /%[^%\n]+%|![^!\n]+!/], ["symbol", /^\s*:[A-Za-z_][\w]*/m], ["keyword", /^\s*(?:rem|REM)\s[^\n]*/m], ["number", /\b\d+\b/]] })),
  entry("vim", () => clike("vim", ["function","endfunction","if","elseif","else","endif","for","endfor","while","endwhile","try","catch","finally","endtry","return","let","unlet","call","execute","normal","set","setlocal","source","autocmd","augroup","command","nnoremap","inoremap","vnoremap","map","nmap","imap","vmap","noremap","highlight","hi","syntax","syn","match","echo","echom","echohl","silent","finish","abort","range","buffer","tab","win"], { aliases: ["vimscript", "viml"], comments: "none", strings: "c", extra: [["comment", /"[^\n]*/], ["variable", /\b[a-z]:\w+|\b[A-Z]\w*\b/], ["number", /\b\d+\b/]] })),
  entry("nix", () => clike("nix", ["assert","else","if","in","inherit","let","or","rec","then","with","import","builtins","derivation","map","foldl","foldr","filter","concatLists","elem","removeAttrs","toString","fromJSON","toJSON"], { comments: "hash", strings: "c", extra: [["attribute", /[A-Za-z_][\w-]*(?=\s*=)/], ["variable", /\$\{[^}]*\}/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=:<>!+*/?-]+|\/\//], ["punctuation", /[{}()[\];,.]/]] })),
  entry("starlark", () => clike("starlark", ["and","break","continue","def","elif","else","for","if","in","lambda","load","not","or","pass","return","struct","rule","aspect","select","depset","glob"], { aliases: ["bazel", "bzl"], comments: "hash", strings: "c+backtick" })),
  entry("coffeescript", () => clike("coffeescript", ["and","await","break","by","catch","class","continue","delete","do","else","extends","false","finally","for","if","in","instanceof","is","isnt","loop","new","no","not","of","off","on","or","return","super","switch","then","this","throw","true","try","typeof","unless","until","when","while","yes","yield"], { aliases: ["coffee"], comments: "hash", strings: "c+backtick", extra: [["operator", /->|=>|=|:/], ["punctuation", /[{}()[\],.;]/]] })),

  // ---- data / config / schema ----
  entry("ini", () => config("ini", { aliases: ["cfg", "conf", "editorconfig"], extra: [["punctuation", /[=]/]] })),
  entry("properties", () => config("properties", { aliases: ["props"], comments: [["comment", /#[^\n]*|![^\n]*/]], extra: [["escape", /\\[nrt\\:= ]/]] })),
  entry("dotenv", () => config("dotenv", { aliases: ["env"], comments: hashComment, extra: [["variable", /\$\{[^}]*\}/], ["operator", /=/]] })),
  entry("nginx", () => config("nginx", { aliases: ["nginxconf"], comments: hashComment, extra: [["keyword", /\b(?:server|location|upstream|proxy_pass|listen|server_name|root|index|try_files|rewrite|return|include|set|if|else|gzip|ssl_certificate|ssl_certificate_key|client_max_body_size|add_header|error_page|access_log|error_log|fastcgi_pass|uwsgi_pass|worker_processes|worker_connections|events|http|types)\b/], ["string", /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/], ["variable", /\$\w+/], ["punctuation", /[{}();]/], ["number", /\b\d+[kmKMgG]?\b/]] })),
  entry("apache", () => config("apache", { aliases: ["httpd"], comments: hashComment, extra: [["keyword", /\b(?:VirtualHost|Directory|Location|Files|IfModule|IfDefine|ServerRoot|DocumentRoot|ServerName|ServerAlias|Listen|LoadModule|ErrorLog|CustomLog|AllowOverride|Require|Options|Order|Allow|Deny|RewriteEngine|RewriteRule|RewriteCond|ProxyPass|ProxyPassReverse|Redirect|Alias|Include|SetEnv|Header|SSLEngine|SSLCertificateFile|SSLCertificateKeyFile)\b/], ["string", /"(?:[^"\\]|\\.)*"/], ["variable", /%\{[^}]*\}/], ["punctuation", /[<>]/], ["number", /\b\d+\b/]] })),
  entry("hcl", () => clike("hcl", ["resource","provider","variable","output","module","data","terraform","locals","for","in","if","else","endfor","endif","true","false","null","each","count","depends_on","lifecycle","provisioner","dynamic","content","backend","required_providers"], { aliases: ["terraform", "tf", "tfvars"], comments: "hash", strings: "c", extra: [["attribute", /[A-Za-z_][\w-]*(?=\s*=)/], ["variable", /\$\{[^}]*\}|\bvar\.[\w.]+|\b[A-Za-z_][\w.]*\.[\w.]+\b/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!]+/], ["punctuation", /[{}()[\],.:]/]] })),
  entry("graphql", () => clike("graphql", ["query","mutation","subscription","fragment","on","type","interface","union","enum","input","scalar","schema","directive","extend","implements","true","false","null"], { aliases: ["gql"], comments: "hash", strings: "c", extra: [["variable", /\$\w+/], ["attribute", /@[A-Za-z_]\w*/], ["number", /\b\d+(?:\.\d+)?\b/], ["punctuation", /[{}()[\],:!=|&]/]] })),
  entry("protobuf", () => clike("protobuf", ["syntax","package","import","option","message","enum","service","rpc","returns","stream","repeated","optional","required","reserved","extend","extensions","oneof","map","public","weak","true","false"], { aliases: ["proto", "proto3"], comments: "c", strings: "c", extra: [["type", /\b(?:double|float|int32|int64|uint32|uint64|sint32|sint64|fixed32|fixed64|sfixed32|sfixed64|bool|string|bytes)\b/], ["number", /\b\d+(?:\.\d+)?\b/], ["punctuation", /[{}()[\];=,.<>]/]] })),
  entry("thrift", () => clike("thrift", ["namespace","include","cpp_include","typedef","struct","union","exception","service","enum","const","required","optional","void","oneway","extends","throws","set","list","map","string","bool","byte","i16","i32","i64","double","binary","slist","senum"], { comments: "c", strings: "c", extra: [["number", /\b\d+(?:\.\d+)?\b/], ["punctuation", /[{}()[\];=,.<>]/]] })),
  entry("cue", () => clike("cue", ["package","import","let","if","for","in","struct","list","string","int","float","bool","bytes","null","top","any","true","false"], { comments: "c", strings: "c", extra: [["attribute", /[A-Za-z_$][\w$]*(?=\s*:)/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+*/-]+/], ["punctuation", /[{}()[\],.:]/]] })),
  entry("jsonnet", () => clike("jsonnet", ["assert","else","error","for","function","if","import","importstr","in","local","null","self","super","tailstrict","then","true","false"], { comments: "c", strings: "c", extra: [["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+*/-]+|::/], ["punctuation", /[{}()[\],.:;]/]] })),
  entry("rego", () => clike("rego", ["package","import","as","default","not","with","some","every","in","if","contains","else","true","false","null","data","input","future","keywords"], { aliases: ["opa"], comments: "hash", strings: "c+backtick", extra: [["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+*/-]+/], ["punctuation", /[{}()[\],.:;]/]] })),
  entry("csv", () => ({ id: "csv", aliases: ["tsv"], rules: [
    { scope: "string", pattern: /"(?:[^"]|"")*"/ },
    { scope: "number", pattern: /(?<=^|,)\s*-?\d+(?:\.\d+)?\s*(?=,|$)/m },
    { scope: "constant", pattern: /\b(?:true|false|null|NA|NaN)\b/i },
    { scope: "punctuation", pattern: /[,\t]/ },
  ] })),
  entry("diff", () => ({ id: "diff", aliases: ["patch"], rules: [
    { scope: "meta", pattern: /^(?:diff|index|---|\+\+\+|@@)[^\n]*/m },
    { scope: "meta", pattern: /^@@[^\n]*@@/m },
    { scope: "key", pattern: /^\+[^\n]*/m },
    { scope: "comment", pattern: /^-[^\n]*/m },
  ] })),
  entry("http", () => ({ id: "http", aliases: ["http-request"], rules: [
    { scope: "keyword", pattern: /^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|TRACE|CONNECT)\b/m },
    { scope: "key", pattern: /^[A-Za-z][\w-]*(?=:)/m },
    { scope: "string", pattern: /"(?:[^"\\]|\\.)*"/ },
    { scope: "meta", pattern: /^HTTP\/[\d.]+ \d{3}[^\n]*/m },
    { scope: "number", pattern: /\b\d{3}\b/ },
  ] })),
  entry("log", () => ({ id: "log", aliases: ["logs"], rules: [
    { scope: "meta", pattern: /\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?/ },
    { scope: "constant", pattern: /\b(?:TRACE|DEBUG|INFO|WARN|WARNING|ERROR|FATAL|CRITICAL)\b/ },
    { scope: "number", pattern: /\b\d+(?:\.\d+)?\b/ },
    { scope: "string", pattern: /"(?:[^"\\]|\\.)*"/ },
    { scope: "key", pattern: /\b[A-Za-z_][\w.-]*(?==)/ },
  ] })),

  // ---- web / styles / templates ----
  entry("scss", () => clike("scss", ["@mixin","@include","@extend","@use","@forward","@import","@if","@else","@each","@for","@while","@function","@return","@media","@supports","@debug","@warn","@error","@content","@at-root","@apply","@layer","@container","!default","!important","!global","true","false","null"], { aliases: ["sass"], comments: "c", strings: "c", extra: [["variable", /\$[\w-]+/], ["selector", /[.#&][\w-]+|::?[\w-]+/], ["property", /[A-Za-z-]+(?=\s*:)/], ["number", /\b\d+(?:\.\d+)?(?:px|em|rem|%|vh|vw|s|ms|deg|fr)?\b/], ["punctuation", /[{}();,:]/]] })),
  entry("less", () => clike("less", ["@import","@media","@supports","@if","@else","@when","@function","@return","@plugin","@arguments","@rest","@import-once","true","false","null"], { comments: "c", strings: "c", extra: [["variable", /@[\w-]+/], ["selector", /[.#&][\w-]+|::?[\w-]+/], ["property", /[A-Za-z-]+(?=\s*:)/], ["number", /\b\d+(?:\.\d+)?(?:px|em|rem|%|vh|vw|s|ms|deg|fr)?\b/], ["punctuation", /[{}();,:]/]] })),
  entry("vue", () => markup("vue", { aliases: ["vuejs", "svelte"], comments: [["comment", /<!--[\s\S]*?-->/], ["comment", /\/\/[^\n]*/]], extra: [["meta", /<(?:template|script|style)(?![^>]*>)/], ["keyword", /\b(?:v-if|v-else|v-else-if|v-for|v-model|v-bind|v-on|v-slot|v-show|v-html|v-text|v-once|v-memo|:[\w-]+|@[\w.-]+|defineProps|defineEmits|defineExpose|ref|reactive|computed|watch|onMounted|onUnmounted|setup|export|import|from|const|let|function|return|if|else|for|of|in|async|await|true|false|null)\b/], ["variable", /\{\{[\s\S]*?\}\}/], ["number", /\b\d+(?:\.\d+)?\b/]] })),
  entry("handlebars", () => markup("handlebars", { aliases: ["hbs", "mustache"], comments: [["comment", /\{\{![\s\S]*?\}\}/], ["comment", /<!--[\s\S]*?-->/]], extra: [["meta", /\{\{\{?\/?(?:#|\/|>|@|!)?[\w.-]+/], ["variable", /\{\{\{?[\s\S]*?\}\}\}?/], ["keyword", /\b(?:if|else|unless|each|with|log|lookup|this)\b/], ["number", /\b\d+(?:\.\d+)?\b/]] })),
  entry("jinja", () => markup("jinja", { aliases: ["jinja2", "liquid", "twig", "nunjucks"], comments: [["comment", /\{#[\s\S]*?#\}/], ["comment", /<!--[\s\S]*?-->/]], extra: [["meta", /\{%-?|\{%-?|\{\{-?|\}\}|\{%-?\}|\}-?%|-?%\}/], ["keyword", /\b(?:if|elif|else|endif|for|endfor|in|not|and|or|is|set|endset|block|endblock|extends|include|import|from|as|macro|endmacro|call|endcall|filter|endfilter|raw|endraw|with|endwith|loop|true|false|none|null|undefined)\b/], ["variable", /\{\{[\s\S]*?\}\}/], ["number", /\b\d+(?:\.\d+)?\b/]] })),
  entry("pug", () => clike("pug", ["doctype","html","head","body","div","span","p","a","img","script","style","link","meta","title","ul","li","table","tr","td","th","form","input","button","label","select","option","textarea","nav","header","footer","main","section","article","aside","if","else","unless","each","for","while","case","when","default","mixin","include","extends","block","append","prepend","yield","-","=","!="], { aliases: ["jade"], comments: "none", strings: "c", extra: [["comment", /\/\/[^\n]*/], ["keyword", /^\s*[a-zA-Z][\w-]*(?=[.#(\s]|$)/m], ["selector", /[.#][\w-]+/], ["attribute", /[\w-]+(?==)/], ["number", /\b\d+(?:\.\d+)?\b/], ["punctuation", /[()[\]{},]/]] })),
  entry("razor", () => markup("razor", { aliases: ["cshtml", "blazor"], comments: [["comment", /@\*[\s\S]*?\*@/], ["comment", /<!--[\s\S]*?-->/]], extra: [["meta", /@[A-Za-z_][\w.]*|@\(/], ["keyword", /\b(?:if|else|foreach|for|while|switch|case|break|continue|return|var|model|using|namespace|class|public|private|protected|async|await|try|catch|finally|throw|new|this|true|false|null|in|await)\b/], ["string", /"(?:[^"\\]|\\.)*"/], ["number", /\b\d+(?:\.\d+)?\b/]] })),

  // ---- query / database ----
  entry("sparql", () => clike("sparql", ["SELECT","CONSTRUCT","DESCRIBE","ASK","FROM","NAMED","WHERE","GROUP","BY","HAVING","ORDER","ASC","DESC","LIMIT","OFFSET","DISTINCT","REDUCED","OPTIONAL","UNION","MINUS","FILTER","BIND","VALUES","SERVICE","PREFIX","BASE","a","true","false"], { aliases: ["rdf", "sparqlql"], comments: "hash", strings: "c", extra: [["variable", /\?[\w]+|\$[\w]+/], ["type", /\b(?:xsd|rdf|rdfs|owl|foaf|dc):[\w]+\b/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!&|^+*/-]+/], ["punctuation", /[{}()[\];,.]/]] })),
  entry("cypher", () => clike("cypher", ["MATCH","OPTIONAL","WHERE","RETURN","WITH","UNION","CREATE","MERGE","SET","DELETE","DETACH","REMOVE","FOREACH","CALL","YIELD","ORDER","BY","ASC","DESC","SKIP","LIMIT","DISTINCT","AS","AND","OR","NOT","XOR","IN","STARTS","ENDS","CONTAINS","IS","NULL","TRUE","FALSE","CASE","WHEN","THEN","ELSE","END","UNWIND","ON","CONSTRAINT","INDEX","DROP","UNIQUE","EXISTS"], { aliases: ["neo4j"], comments: "c", strings: "c", extra: [["variable", /\b[a-zA-Z_]\w*(?=\s*:)/], ["property", /\.[A-Za-z_]\w*/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!+\-*/|]+/], ["punctuation", /[{}()[\],;:]/]] })),
  entry("plsql", () => clike("plsql", ["SELECT","FROM","WHERE","GROUP","BY","HAVING","ORDER","INSERT","INTO","VALUES","UPDATE","SET","DELETE","CREATE","ALTER","DROP","TABLE","VIEW","INDEX","SEQUENCE","TRIGGER","PROCEDURE","FUNCTION","PACKAGE","BODY","DECLARE","BEGIN","END","IF","THEN","ELSE","ELSIF","LOOP","FOR","WHILE","EXIT","RETURN","EXCEPTION","WHEN","OTHERS","COMMIT","ROLLBACK","CURSOR","OPEN","FETCH","CLOSE","TYPE","IS","AS","AND","OR","NOT","NULL","IN","BETWEEN","LIKE","EXISTS","JOIN","LEFT","RIGHT","INNER","OUTER","ON","UNION","ALL","DISTINCT","CASE","PRAGMA","CONSTANT","VARCHAR2","NUMBER","DATE","BOOLEAN","RECORD","OUT","INOUT"], { aliases: ["oracle", "tsql", "mysql", "postgresql", "postgres", "sqlite3", "hive"], comments: "dash", strings: "c", extra: [["variable", /:\w+|\b\w+\.\w+/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|+*/-]+|\|\|/], ["punctuation", /[()[\];,.]/]] })),
  entry("mongodb", () => clike("mongodb", ["db","find","findOne","insertOne","insertMany","updateOne","updateMany","deleteOne","deleteMany","aggregate","count","distinct","createIndex","dropIndex","sort","limit","skip","project","match","group","unwind","lookup","out","merge","set","unset","inc","push","pull","addToSet","rename","min","max","currentDate","true","false","null"], { aliases: ["mongo", "mongosh"], comments: "c", strings: "c", extra: [["operator", /\$[A-Za-z_]\w*/], ["number", /\b\d+(?:\.\d+)?\b/], ["punctuation", /[{}()[\],.:;]/]] })),

  // ---- hardware / low level ----
  entry("x86asm", () => clike("x86asm", ["mov","push","pop","add","sub","mul","imul","div","idiv","inc","dec","neg","not","and","or","xor","shl","shr","sal","sar","rol","ror","cmp","test","jmp","je","jne","jz","jnz","jg","jge","jl","jle","ja","jb","call","ret","int","syscall","nop","lea","xchg","cdq","cqo","leave","enter","pushf","popf","cli","sti","hlt","rep","movsb","movsq","stosb","lodsb","scasb"], { aliases: ["asm", "nasm", "gas", "s"], comments: "semi", strings: "c", extra: [["meta", /^\s*\.[a-z]+\b/m], ["variable", /%\w+|\$\w+/], ["symbol", /^\s*[\w.$]+:/m], ["number", /\b(?:0[xX][0-9a-fA-F]+|\d+)\b/], ["punctuation", /[()[\]{},]/]] })),
  entry("wat", () => clike("wat", ["module","func","param","result","local","global","memory","data","elem","table","export","import","start","type","mut","block","loop","if","else","end","br","br_if","br_table","return","call","call_indirect","drop","select","unreachable","nop","i32","i64","f32","f64","local.get","local.set","local.tee","global.get","global.set","memory.grow","memory.size","i32.const","i64.const","f32.const","f64.const","i32.add","i32.sub","i32.mul","i32.div_s","i32.and","i32.or","i32.xor","i32.eqz","i32.lt_s","i32.gt_s"], { aliases: ["wasm", "webassembly"], comments: "semi", strings: "c", extra: [["variable", /\$[\w.]+/], ["number", /\b\d+(?:\.\d+)?\b/], ["punctuation", /[()]/]] })),
  entry("llvm", () => clike("llvm", ["define","declare","global","constant","internal","external","private","linkonce","weak","common","dso_local","type","attributes","target","datalayout","triple","ret","br","switch","indirectbr","invoke","resume","unreachable","alloca","load","store","getelementptr","add","sub","mul","udiv","sdiv","urem","srem","shl","lshr","ashr","and","or","xor","icmp","fcmp","phi","select","call","tail","va_arg","landingpad","extractvalue","insertvalue","bitcast","trunc","zext","sext","fptrunc","fpext","fptoui","fptosi","uitofp","sitofp","ptrtoint","inttoptr","addrspacecast","true","false","null","undef","zeroinitializer"], { aliases: ["ir", "ll"], comments: "semi", strings: "c", extra: [["type", /\b(?:i\d+|float|double|void|ptr|opaque)\b/], ["variable", /%[\w.]+|@[\w.$]+/], ["number", /\b\d+(?:\.\d+)?\b/], ["punctuation", /[()[\]{},]/]] })),

  // ---- build / infra ----
  entry("makefile", () => clike("makefile", ["include","ifeq","ifneq","ifdef","ifndef","else","endif","define","endef","export","unexport","override","vpath",".PHONY",".SUFFIXES",".DEFAULT_GOAL",".RECIPEPREFIX","subst","patsubst","strip","findstring","filter","filter-out","sort","word","wordlist","words","firstword","lastword","dir","notdir","suffix","basename","addsuffix","addprefix","join","wildcard","realpath","abspath","if","or","and","foreach","call","value","eval","origin","flavor","shell","error","warning","info"], { aliases: ["make", "mk"], comments: "hash", strings: "c", extra: [["variable", /\$\([^)]*\)|\$\{[^}]*\}|\$[@<^?*+]/], ["symbol", /^[^\s:#=]+(?=:)/m], ["operator", /[:?+]?=|::/], ["punctuation", /[()[\]{};,]/], ["number", /\b\d+\b/]] })),
  entry("cmake", () => clike("cmake", ["add_executable","add_library","target_link_libraries","target_include_directories","target_compile_options","target_compile_definitions","include_directories","set","unset","list","string","file","find_package","find_path","find_library","find_file","include","if","elseif","else","endif","foreach","endforeach","while","endwhile","function","endfunction","macro","endmacro","project","cmake_minimum_required","option","message","install","add_subdirectory","enable_testing","add_test","set_property","get_property","configure_file","execute_process","add_custom_command","add_custom_target","add_dependencies","define_property"], { comments: "hash", strings: "c", extra: [["variable", /\$\{[^}]*\}/], ["property", /[A-Z][A-Z0-9_]*(?=\s)/], ["number", /\b\d+(?:\.\d+)?\b/], ["punctuation", /[()[\]{}]/]] })),
  entry("puppet", () => clike("puppet", ["class","define","node","include","require","contain","inherit","if","elsif","else","unless","case","when","default","and","or","not","in","true","false","undef","nil","file","package","service","exec","user","group","cron","mount","host","notify","augeas","concat","stdlib","ensure","present","absent","latest","running","stopped","enabled","disabled"], { comments: "hash", strings: "c", extra: [["variable", /\$\{[^}]*\}|\$[A-Za-z_]\w*/], ["attribute", /[A-Za-z_]\w*(?=\s*=>)/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /=>|[=<>!]+/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("nunjucks", () => markup("nunjucks", { comments: [["comment", /\{#[\s\S]*?#\}/]], extra: [["meta", /\{%-?|\{%-?|\{\{-?|\}\}|\{%-?\}|\}-?%|-?%\}/], ["keyword", /\b(?:if|elif|else|endif|for|endfor|in|not|and|or|is|set|endset|block|endblock|extends|include|import|from|as|macro|endmacro|call|endcall|filter|endfilter|raw|endraw|with|endwith|loop|true|false|none)\b/], ["variable", /\{\{[\s\S]*?\}\}/], ["number", /\b\d+(?:\.\d+)?\b/]] })),

  // ---- docs / markup ----
  entry("latex", () => clike("latex", ["documentclass","usepackage","begin","end","newcommand","renewcommand","providecommand","def","gdef","let","newenvironment","renewenvironment","section","subsection","subsubsection","chapter","part","paragraph","subparagraph","label","ref","eqref","cite","bibliography","bibliographystyle","item","caption","includegraphics","textbf","textit","emph","underline","texttt","frac","sqrt","sum","int","prod","lim","infty","partial","nabla","alpha","beta","gamma","delta","epsilon","theta","lambda","mu","pi","sigma","tau","phi","omega","left","right","quad","qquad","hspace","vspace","newline","linebreak","tableofcontents","maketitle","title","author","date","abstract","footnote","href","url","verb","verbatim"], { aliases: ["tex", "sty", "cls", "bibtex"], comments: "pct", strings: "c", extra: [["macro", /\\[A-Za-z@]+\*?/], ["punctuation", /[{}()[\]&$#^_~]/], ["number", /\b\d+(?:\.\d+)?\b/]] })),
  entry("rst", () => ({ id: "rst", aliases: ["restructuredtext"], rules: [
    { scope: "section", pattern: /^[=\-~^"'`#*+]{3,}\s*$/m },
    { scope: "meta", pattern: /^\.\. [\w-]+::[^\n]*/m },
    { scope: "keyword", pattern: /^\s*:(?:[\w-]+):/m },
    { scope: "string", pattern: /``[^`]*``|`[^`]*`/ },
    { scope: "tag", pattern: /\*\*[^*\n]+\*\*|\*[^*\n]+\*/ },
    { scope: "key", pattern: /`[^`]+`_/ },
    { scope: "comment", pattern: /^\.\.[^\n]*/m },
  ] })),
  entry("asciidoc", () => ({ id: "asciidoc", aliases: ["adoc"], rules: [
    { scope: "section", pattern: /^={1,6}\s+[^\n]*/m },
    { scope: "meta", pattern: /^:[^:\n]+:/m },
    { scope: "keyword", pattern: /^\[(?:source|code|quote|note|tip|warning|important|caution|sidebar|example|listing|literal|verse|abstract|appendix|glossary|bibliography|index|include|image|video|audio|anchor|xref|link|kbd|btn|menu)\][^\n]*/m },
    { scope: "string", pattern: /`[^`]*`|\+[^+\n]*\+/ },
    { scope: "tag", pattern: /\*\*[^*\n]+\*\*|__[^_\n]+__/ },
    { scope: "comment", pattern: /^\/\/[^\n]*/m },
    { scope: "punctuation", pattern: /[{}[\]()]/ },
  ] })),
  entry("org", () => ({ id: "org", aliases: ["orgmode"], rules: [
    { scope: "section", pattern: /^\*+\s+[^\n]*/m },
    { scope: "keyword", pattern: /^#\+[A-Za-z_]+:?/m },
    { scope: "meta", pattern: /^\s*[-+] \[[ X-]\] |^\s*[-+*]\s/m },
    { scope: "string", pattern: /=[^=\n]+=|~[^~\n]+~/ },
    { scope: "tag", pattern: /\*[^*\n]+\*|\/[^\/\n]+\// },
    { scope: "comment", pattern: /^#[^\n]*/m },
    { scope: "punctuation", pattern: /[()[\]{}]/ },
  ] })),
  entry("mermaid", () => clike("mermaid", ["graph","flowchart","sequenceDiagram","classDiagram","stateDiagram","stateDiagram-v2","erDiagram","gantt","pie","mindmap","timeline","journey","gitGraph","quadrantChart","requirementDiagram","C4Context","C4Container","sankey-beta","treemap-beta","xychart-beta","block-beta","packet-beta","kanban","architecture-beta","participant","actor","note","activate","deactivate","loop","alt","else","opt","par","and","rect","critical","break","title","section","dateFormat","axisFormat","excludes","todayMarker","class","subgraph","end","direction","style","classDef","click","linkStyle","%%","true","false"], { aliases: ["mmd"], comments: "pct", strings: "c", extra: [["operator", /-->|---|-\.->|==>|--x|--o|<-->/], ["keyword", /^\s*(?:subgraph|end|class|state|note|participant|actor)\b/m], ["number", /\b\d+(?:\.\d+)?\b/], ["punctuation", /[{}()[\];,:|]/]] })),
  entry("plantuml", () => clike("plantuml", ["@startuml","@enduml","participant","actor","boundary","control","entity","database","collections","queue","class","abstract","interface","enum","struct","state","note","left","right","top","bottom","of","as","usecase","package","namespace","component","folder","frame","cloud","node","artifact","storage","agent","stack","card","rectangle","hexagon","person","skinparam","title","header","footer","legend","caption","alt","else","opt","loop","par","break","critical","group","activate","deactivate","destroy","create","return","autonumber","hide","show","scale","left to right direction","top to bottom direction"], { aliases: ["puml"], comments: "none", strings: "c", extra: [["comment", /'[^\n]*/], ["comment", /\/'[\s\S]*?'\//], ["operator", /-->|<--|<\.\.>|\.\.>|--\||\|\|--|<\|\|/], ["number", /\b\d+(?:\.\d+)?\b/], ["punctuation", /[{}()[\];,:]/]] })),

  // ---- misc languages ----
  entry("racket", () => functional("racket", ["define","lambda","let","let*","letrec","letrec*","if","cond","case","and","or","not","begin","do","delay","quote","quasiquote","unquote","set!","else","require","provide","module","struct","class","match","for","for/list","for/fold","when","unless","define-syntax","syntax-rules","parameterize","with-handlers","begin-for-syntax","#lang","#require","#provide","#define"], { comments: "semi", symbols: true, extra: [["comment", /#\|[\s\S]*?\|#/], ["meta", /#lang\b/]] })),
  entry("idris", () => functional("idris", ["data","type","record","class","instance","interface","implementation","where","let","in","do","if","then","else","case","of","match","with","total","partial","mutual","namespace","import","export","public","private","abstract","implicit","default","auto","infix","infixl","infixr","forall","namespace"], { comments: "dash", symbols: false, strings: true, extra: [["comment", /\{-[\s\S]*?-\}/], ["type", /\b[A-Z][\w']*\b/], ["operator", /[+\-*/=<>|&!:$]+/], ["punctuation", /[()[\]{},]/]] })),
  entry("lean", () => functional("lean", ["def","theorem","lemma","example","axiom","constant","structure","class","instance","inductive","coinductive","abbrev","opaque","namespace","section","end","open","import","export","variable","variables","universe","universes","attribute","local","scoped","private","protected","partial","noncomputable","unsafe","mutual","where","with","do","let","have","show","from","by","fun","match","if","then","else","in","return","sorry","admit","rw","simp","exact","apply","intro","intros","cases","induction","constructor","rfl","assumption","calc","this"], { aliases: ["lean4"], comments: "dash", symbols: false, strings: true, extra: [["comment", /\/-[\s\S]*?-\//], ["type", /\b[A-Z][\w']*\b/], ["operator", /[+\-*/=<>|&!:$]+|→|←|↔/], ["punctuation", /[()[\]{}⟨⟩,]/]] })),
  entry("coq", () => functional("coq", ["Definition","Fixpoint","CoFixpoint","Lemma","Theorem","Remark","Fact","Corollary","Proposition","Example","Inductive","CoInductive","Record","Structure","Class","Instance","Notation","Infix","Section","Module","End","Require","Import","Export","Open","Close","Variable","Variables","Hypothesis","Hypotheses","Parameter","Parameters","Axiom","Axioms","Context","Proof","Qed","Defined","Admitted","Abort","Goal","Save","Print","Check","Search","Induction","Destruct","intros","intro","apply","exact","rewrite","simpl","auto","eauto","lia","omega","congruence","reflexivity","symmetry","transitivity","split","left","right","exists","constructor","discriminate","injection","contradiction","assumption","trivial","ring","field","tauto","firstorder","unfold","fold","pattern","set","pose","assert","cut","specialize","generalize","dependent","clear","rename","move","case","elim","induction"], { comments: "none", symbols: false, strings: true, extra: [["comment", /\(\*[\s\S]*?\*\)/], ["type", /\b[A-Z][\w']*\b/], ["operator", /[+\-*/=<>|&!:$]+|->|<->/], ["punctuation", /[()[\]{}.,]/]] })),
  entry("forth", () => functional("forth", [":",";","variable","constant","create","does>","value","to","defer","include","require","word","char","bl","dup","drop","swap","over","rot","nip","tuck","pick","roll","2dup","2drop","2swap","2over","if","else","then","begin","until","while","repeat","again","leave","exit","recurse","case","of","endof","endcase","do","loop","+loop","i","j","'","[","]","literal","state","base","here","allot","align","comma","c,","count","type","emit","cr","space","spaces","accept","expect","key","query","abort","quit","bye","true","false"], { comments: "none", symbols: false, strings: true, extra: [["comment", /\\ [^\n]*|\([^)]\)/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[+\-*/=<>@!?:]+/], ["punctuation", /[;]/]] })),
  entry("factor", () => functional("factor", ["USING","USE","IN","DEFER",":",";","!","SYMBOL","TUPLE","MIXIN","INSTANCE","GENERIC","MATH","QUALIFIED","VARS","CONSTANT","ALIAS","TYPEDEF","HOOK","MAIN","FROM","EXCLUDE","RENAME","POSTPONE","<<",">>","PREDICATE","UNION","INTERSECT","SUBSET","sequence","array","string","math","io","kernel","syntax","assocs","namespaces","classes","vectors","lists","hashtables","sets","quotations","combinators","accessors","slots","mirrors","prettyprint","formatting","continuations","debugger","inspector","listener","compiler","optimizer","system","vocabs","words","help","see","edit","reload","watch","time","benchmark","profiler","coverage","memoize","delimiter","fry","call-next-method","M\\_","HOOK:","MAIN:","PREDICATE:","TUPLE:","MIXIN:","INSTANCE:","GENERIC:"], { comments: "none", symbols: false, strings: true, extra: [["comment", /![^\n]*/], ["symbol", /[A-Za-z_][\w?!<>=\-+*/]*:/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[+\-*/=<>|&!?:]+/], ["punctuation", /[()[\]{}.;,]/]] })),
  entry("wolfram", () => clike("wolfram", ["Module","Block","With","Function","If","Do","While","For","Switch","Which","Table","Array","Map","Apply","Select","Cases","Replace","ReplaceAll","Rule","RuleDelayed","Set","SetDelayed","Clear","ClearAll","Append","AppendTo","Prepend","Join","Take","Drop","Part","Length","Dimensions","Sort","SortBy","Reverse","Flatten","Transpose","Total","Mean","Median","StandardDeviation","Plot","Plot3D","ListPlot","Graphics","Style","Text","D","Integrate","Solve","Simplify","Expand","Factor","Limit","Series","Sum","Product","N","NumericQ","IntegerQ","RealQ","StringQ","ListQ","Head","True","False","Null","None","All","Infinity","Pi","E","I"], { aliases: ["mathematica", "wl", "mma"], comments: "none", strings: "c", extra: [["comment", /\(\*[\s\S]*?\*\)/], ["symbol", /[A-Za-z$][\w$]*(?=\[)/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[+\-*/^=<>!@&|?~]+|:>|:=|->|<>/], ["punctuation", /[{}()[\];,.]/]] })),
  entry("sas", () => clike("sas", ["data","set","run","proc","quit","if","then","else","do","end","while","until","loop","array","length","input","infile","file","put","output","merge","by","where","keep","drop","rename","retain","format","informat","label","attrib","cards","datalines","stop","return","goto","link","select","when","otherwise","define","create","table","view","insert","into","values","update","delete","from","group","order","having","distinct","join","left","right","inner","outer","on","as","not","and","or","in","between","like","null","true","false"], { comments: "none", strings: "c", extra: [["comment", /\*[^\n]*;/], ["variable", /&\w+\.?/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|^+\-*/]+/], ["punctuation", /[()[\]{};.,]/]] })),
  entry("stata", () => clike("stata", ["program","end","local","global","tempvar","tempname","tempfile","scalar","matrix","mata","mata:","if","else","while","foreach","forvalues","continue","break","exit","return","ereturn","sreturn","display","set","use","save","clear","generate","replace","egen","drop","keep","rename","sort","gsort","merge","append","collapse","reshape","encode","decode","destring","tostring","summarize","tabulate","regress","logit","probit","xtreg","ivregress","predict","test","lincom","nlcom","margins","esttab","estout","graph","twoway","scatter","line","histogram","kdensity","boxplot","pie","export","import","insheet","outsheet","odbc","putexcel","putdocx","label","notes","describe","codebook","list","browse","edit","do","run","include","assert","capture","quietly","noisily","version","syntax","args","gettoken","confirm","file","fopen","fwrite","fclose"], { aliases: ["do"], comments: "none", strings: "c", extra: [["comment", /\*[^\n]*/], ["variable", /`\w+'|\$\{?\w+\}?/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|^+\-*/]+/], ["punctuation", /[()[\]{};.,]/]] })),
  entry("abap", () => clike("abap", ["REPORT","PROGRAM","FORM","ENDFORM","FUNCTION","ENDFUNCTION","METHOD","ENDMETHOD","CLASS","ENDCLASS","INTERFACE","ENDINTERFACE","MODULE","ENDMODULE","IF","ELSE","ELSEIF","ENDIF","CASE","WHEN","ENDCASE","LOOP","ENDLOOP","WHILE","ENDWHILE","DO","ENDDO","SELECT","ENDSELECT","INSERT","UPDATE","DELETE","MODIFY","APPEND","COLLECT","SORT","READ","WRITE","MOVE","CLEAR","REFRESH","FREE","CHECK","EXIT","CONTINUE","RETURN","CALL","PERFORM","SUBMIT","LEAVE","STOP","MESSAGE","COMMIT","ROLLBACK","SET","GET","PARAMETERS","TABLES","DATA","TYPES","CONSTANTS","FIELD-SYMBOLS","STATICS","INCLUDE","DEFINE","END-OF-DEFINITION","AND","OR","NOT","IN","BETWEEN","LIKE","IS","INITIAL","NULL","TRUE","FALSE"], { comments: "none", strings: "single", extra: [["comment", /^\*[^\n]*/m], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>+-]+/], ["punctuation", /[()[\]{}.,:]/]] })),
  entry("apex", () => clike("apex", ["abstract","and","as","asc","break","by","case","catch","class","continue","default","delete","desc","do","else","enum","extends","false","final","finally","for","from","global","group","having","if","implements","in","inner","insert","instanceof","interface","into","is","join","last","like","limit","list","map","new","not","null","offset","on","or","outer","override","private","protected","public","return","select","set","static","super","switch","testmethod","then","this","throw","trigger","true","try","undelete","update","upsert","using","virtual","void","webservice","when","where","while","with","without","sharing"], { aliases: ["sfdc"], comments: "c", strings: "c", decorators: true })),
  entry("move", () => clike("move", ["module","script","struct","resource","fun","public","entry","native","friend","const","let","mut","ref","copy","move","borrow","use","as","if","else","while","loop","for","in","return","break","continue","abort","assert","true","false","u8","u16","u32","u64","u128","u256","bool","address","signer","vector","option","string","bytes","phantom"], { aliases: ["aptos", "sui"], comments: "c", strings: "c", extra: [["attribute", /#\[[^\]]*\]/], ["macro", /\b\w+!/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+\-*/]+/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("cairo", () => clike("cairo", ["fn","let","mut","const","struct","enum","trait","impl","of","mod","use","as","pub","priv","ref","return","if","else","match","loop","while","for","in","break","continue","true","false","felt252","u8","u16","u32","u64","u128","u256","bool","array","Array","Tuple","Option","Result","assert","panic","with","component","storage","event","constructor","view","external"], { comments: "c", strings: "c", extra: [["attribute", /#\[[^\]]*\]/], ["macro", /\b\w+!/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+\-*/%]+/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("vyper", () => clike("vyper", ["def","event","struct","enum","interface","implements","uses","initializes","exports","public","constant","immutable","transient","indexed","payable","nonpayable","view","pure","external","internal","self","log","assert","raise","return","pass","if","else","elif","for","in","range","break","continue","and","or","not","True","False","None","uint256","int256","address","bool","bytes32","String","Bytes","HashMap","DynArray","empty","msg","block","tx","chain","send","raw_call","selfdestruct","create_minimal_proxy_to","create_forwarder_to","create_copy_of","create_from_blueprint"], { comments: "hash", strings: "c", extra: [["meta", /@[A-Za-z_]\w*/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+\-*/%]+/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("gleam", () => clike("gleam", ["as","assert","case","const","fn","if","else","import","let","opaque","panic","pub","return","todo","type","use","echo","true","false","Nil","Ok","Error","Some","None","Int","Float","String","Bool","List","Result","Option","BitArray","Dict"], { comments: "c", strings: "c", extra: [["type", /\b[A-Z][\w]*\b/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+\-*/%.]+|<-/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("odin", () => clike("odin", ["package","import","foreign","proc","struct","union","enum","map","bit_set","distinct","using","where","when","if","else","for","switch","case","in","do","break","continue","return","defer","asm","dynamic","transmute","cast","auto_cast","typeid","size_of","align_of","offset_of","swizzle","complex","quaternion","matrix","string","cstring","rune","bool","b8","b16","b32","b64","i8","i16","i32","i64","i128","u8","u16","u32","u64","u128","f16","f32","f64","int","uint","uintptr","rawptr","any","true","false","nil"], { comments: "c", strings: "c+backtick", extra: [["attribute", /@[A-Za-z_]\w*/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+\-*/%:~]+/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("hare", () => clike("hare", ["let","const","def","fn","type","struct","union","enum","match","switch","case","if","else","for","while","do","break","continue","return","yield","defer","export","use","as","is","as","abort","assert","insert","append","delete","free","alloc","i8","i16","i32","i64","u8","u16","u32","u64","int","uint","size","f32","f64","bool","char","str","void","opaque","nullable","true","false","null","undef"], { comments: "c", strings: "c+backtick", extra: [["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+\-*/%]+/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("v", () => clike("v", ["module","import","pub","fn","struct","interface","enum","union","type","const","mut","mut","unsafe","shared","lock","rlock","select","go","spawn","defer","return","break","continue","for","in","if","else","match","else","or","as","is","asm","true","false","none","some","err","ok","int","i8","i16","i32","i64","u8","u16","u32","u64","f32","f64","bool","string","rune","voidptr","byteptr","charptr","array","map","chan","thread","size_t","usize","isize","string_interpolation","dump","panic","exit","assert","error","typeof","sizeof","isreftype","typeof"], { aliases: ["vlang"], comments: "c", strings: "c+backtick", extra: [["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+\-*/%]+|:=|<-/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("carbon", () => clike("carbon", ["fn","var","let","const","class","interface","impl","extends","alias","struct","enum","variant","constraint","fn","if","else","for","while","match","case","default","return","break","continue","import","package","library","namespace","extern","abstract","final","private","protected","public","template","typename","auto","Self","self","true","false","bool","i8","i16","i32","i64","u8","u16","u32","u64","f32","f64","String","Array","Slice","Optional","Result"], { comments: "c", strings: "c", extra: [["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+\-*/%]+|->|=>/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("mojo", () => clike("mojo", ["fn","def","struct","trait","impl","alias","var","let","const","owned","borrowed","inout","ref","raises","async","await","return","yield","if","else","elif","for","while","break","continue","pass","import","from","as","with","try","except","finally","raise","assert","del","global","nonlocal","lambda","True","False","None","Int","Float","String","Bool","List","Dict","Tuple","Optional","Pointer","SIMD","DType","Tensor"], { comments: "hash", strings: "c+backtick", decorators: true, extra: [["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+\-*/%@]+/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("sqlplus", () => clike("sqlplus", ["SET","COLUMN","DEFINE","ACCEPT","PROMPT","SPOOL","START","@","@@","RUN","LIST","CHANGE","APPEND","INPUT","DEL","EDIT","EXIT","QUIT","CONNECT","DISCONNECT","DESCRIBE","SHOW","CLEAR","BREAK","COMPUTE","TTITLE","BTITLE","REPHEADER","REPFOOTER","PAGE","LINESIZE","PAGESIZE","FEEDBACK","HEADING","TIMING","TIME","ECHO","TERM","SERVEROUTPUT","AUTOTRACE","EXPLAIN","ANALYZE","SELECT","FROM","WHERE","ORDER","BY","GROUP","HAVING","INSERT","UPDATE","DELETE","CREATE","ALTER","DROP","GRANT","REVOKE","COMMIT","ROLLBACK","BEGIN","END","DECLARE","IF","THEN","ELSE","LOOP","FOR","WHILE","EXCEPTION","WHEN","OTHERS","NULL","AND","OR","NOT","IN","BETWEEN","LIKE","EXISTS","JOIN","ON","UNION","ALL","DISTINCT","AS","IS"], { comments: "dash", strings: "c", extra: [["variable", /&\w+|:[\w]+/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|+*/-]+|\|\|/], ["punctuation", /[()[\];,.]/]] })),
  entry("ipynb", () => ({ id: "ipynb", aliases: ["jupyter", "notebook"], rules: [
    { scope: "key", pattern: /"(?:cells|metadata|nbformat|nbformat_minor|source|outputs|execution_count|code|markdown|raw|stream|stdout|stderr|execute_result|display_data|text|html|image\/png|application\/json|name|text\/plain|error|ename|evalue|traceback|collapsed|scrolled|outputs_hidden|execution|iopub|shell)"(?=\s*:)/ },
    { scope: "string", pattern: /"(?:[^"\\]|\\.)*"/ },
    { scope: "number", pattern: /\b\d+(?:\.\d+)?\b/ },
    { scope: "constant", pattern: /\b(?:true|false|null)\b/ },
    { scope: "punctuation", pattern: /[{}[\]:,]/ },
  ] })),
  entry("srt", () => ({ id: "srt", aliases: ["subrip", "vtt"], rules: [
    { scope: "number", pattern: /^\d+\s*$/m },
    { scope: "meta", pattern: /\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->\s*\d{2}:\d{2}:\d{2}[,.]\d{3}[^\n]*/ },
    { scope: "tag", pattern: /<\/?[A-Za-z][^>\n]*>/ },
    { scope: "string", pattern: /\{[^}\n]*\}/ },
  ] })),
  entry("dot", () => clike("dot", ["digraph","graph","subgraph","node","edge","strict","rankdir","rank","splines","bgcolor","fontname","fontsize","label","style","shape","color","fillcolor","penwidth","weight","constraint","dir","arrowhead","arrowtail","ltail","lhead","lgroup","rgroup","compound","cluster","nodesep","ranksep","margin","pad","ratio","size","orientation","rotate","landscape","center","overlap","remincross","true","false"], { aliases: ["graphviz", "gv"], comments: "c", strings: "c", extra: [["operator", /->|--/], ["attribute", /[A-Za-z_]\w*(?=\s*=)/], ["number", /\b\d+(?:\.\d+)?\b/], ["punctuation", /[{}()[\];,=]/]] })),
  entry("systemd", () => config("systemd", { aliases: ["unit", "service"], comments: [["comment", /#[^\n]*|;[^\n]*/]], extra: [["keyword", /^\s*\[(?:Unit|Service|Install|Socket|Timer|Mount|Automount|Path|Target|Slice|Scope|Exchange)\]/m], ["key", /^\s*[A-Za-z][\w-]*(?==)/m], ["operator", /=/], ["number", /\b\d+(?:\.\d+)?\b/]] })),
  entry("desktop", () => config("desktop", { aliases: ["desktop-entry", "ini-desktop"], comments: [["comment", /#[^\n]*/]], extra: [["keyword", /^\s*\[(?:Desktop Entry|Desktop Action [^\]]+)\]/m], ["key", /^\s*[A-Za-z][\w-]*(?:\[[^\]]+\])?(?==)/m], ["operator", /=/], ["number", /\b\d+(?:\.\d+)?\b/]] })),
  entry("gitconfig", () => config("gitconfig", { aliases: ["gitignore", "gitattributes", "gitmodules"], comments: [["comment", /#[^\n]*/], ["comment", /;[^\n]*/]], extra: [["section", /^\s*\[[^\]\n]+\]/m], ["key", /^\s*[A-Za-z][\w.-]*(?=\s*=)/m], ["operator", /=/], ["number", /\b\d+\b/]] })),
  entry("requirements", () => config("requirements", { aliases: ["pip-requirements", "constraints"], comments: hashComment, extra: [["keyword", /^\s*-r\s|^\s*-e\s|^\s*--/m], ["operator", /[<>=!~]+|==|>=|<=|!=|~=/], ["number", /\b\d+(?:\.\d+)*\b/]] })),
  entry("sbt", () => clike("sbt", ["name","version","scalaVersion","libraryDependencies","addCompilerPlugin","scalacOptions","javacOptions","resolvers","publishTo","credentials","aggregate","dependsOn","lazy val","val","def","object","class","trait","extends","with","import","package","if","else","for","yield","match","case","new","this","super","true","false","null","Some","None","Left","Right","Seq","List","Map","Set","Option","Future","Try","Either"], { comments: "c", strings: "c", extra: [["number", /\b\d+(?:\.\d+)*\b/], ["operator", /[=<>!|&+\-*/%]+|:=|=>|<-/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("cabal", () => config("cabal", { comments: [["comment", /--[^\n]*/]], extra: [["keyword", /^\s*[A-Za-z][\w-]*(?=:)/m], ["operator", /:/], ["number", /\b\d+(?:\.\d+)*\b/]] })),
  entry("slim", () => markup("slim", { aliases: ["slimrb"], comments: [["comment", /\/![^\n]*/]], extra: [["keyword", /^\s*[a-zA-Z][\w-]*(?=[.#(\s]|$)/m], ["selector", /[.#][\w-]+/], ["attribute", /[\w-]+(?==)/], ["meta", /^\s*[-=](?=\s)/m], ["variable", /\{\{[\s\S]*?\}\}/], ["string", /"(?:[^"\\]|\\.)*"|'[^']*'/], ["number", /\b\d+(?:\.\d+)?\b/]] })),
  entry("haml", () => markup("haml", { aliases: ["hamlrb"], comments: [["comment", /^\s*-#\s[^\n]*/m], ["comment", /^\s*\/\s[^\n]*/m]], extra: [["keyword", /^\s*%[a-zA-Z][\w-]*/m], ["selector", /[.#][\w-]+/], ["attribute", /[\w-]+(?==)/], ["meta", /^\s*[-=!]\s/m], ["variable", /#\{[^}]*\}/], ["string", /"(?:[^"\\]|\\.)*"|'[^']*'/], ["number", /\b\d+(?:\.\d+)?\b/]] })),
  entry("erb", () => markup("erb", { aliases: ["eruby", "rhtml"], comments: [["comment", /<%#[\s\S]*?%>/], ["comment", /<!--[\s\S]*?-->/]], extra: [["meta", /<%[-=]?|[-]?%>/], ["keyword", /\b(?:if|elsif|else|end|unless|while|until|for|in|do|begin|rescue|ensure|return|break|next|yield|def|class|module|self|nil|true|false|and|or|not|case|when|then|require|include|extend|attr_accessor|attr_reader|attr_writer|puts|print|p)\b/], ["variable", /<%=\s*[\s\S]*?%>/], ["string", /"(?:[^"\\]|\\.)*"|'[^']*'/], ["number", /\b\d+(?:\.\d+)?\b/]] })),
  entry("beef", () => clike("beef", ["namespace","class","struct","enum","interface","extension","method","func","var","let","const","static","public","private","protected","internal","override","virtual","abstract","sealed","partial","new","delete","if","else","for","while","do","switch","case","default","break","continue","return","yield","defer","using","namespace","this","base","true","false","null","void","int","int8","int16","int32","int64","uint","uint8","uint16","uint32","uint64","float","double","bool","char","String","StringView","Span","List","Dictionary","Result","Nullable","delegate","event","operator","implicit","explicit","sizeof","typeof","nameof","checked","unchecked","lock","try","catch","finally","throw","params","ref","out","in","is","as","when","where","get","set","add","remove"], { aliases: ["beeflang"], comments: "c", strings: "c+backtick", decorators: true })),
  entry("wren", () => clike("wren", ["class","is","extends","import","as","var","let","const","static","foreign","fn","if","else","while","for","in","do","break","continue","return","true","false","null","this","super","new","construct","operator","get","set","_","Fiber","Fn","List","Map","Num","String","Bool","Null","Class","Sequence","Range","System","Math","Random","Timer"], { comments: "c", strings: "c", extra: [["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+\-*/%]+/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("jai", () => clike("jai", ["proc","struct","enum","union","using","import","load","inline","no_inline","if","else","for","while","do","break","continue","return","defer","case","then","true","false","null","s8","s16","s32","s64","u8","u16","u32","u64","int","float","double","bool","string","array","Any","Code","Context","Allocator","Print","Math","Basic","String","Array","Hash_Table","Pool","Stack"], { comments: "c", strings: "c", extra: [["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+\-*/%]+|->/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("janet", () => functional("janet", ["def","defn","defmacro","defm","var","let","fn","do","if","when","unless","cond","case","and","or","not","while","loop","each","eachp","map","filter","reduce","fold","begin","break","continue","return","try","catch","finally","throw","import","use","require","quote","quasiquote","unquote","splice","set","put","get","length","first","last","next","pairs","keys","values","string","symbol","keyword","number","boolean","nil","true","false"], { comments: "hash", symbols: true, extra: [["keyword", /:[A-Za-z_][\w-]*/], ["string", /"(?:[^"\\]|\\.)*"/], ["number", /\b\d+(?:\.\d+)?\b/]] })),
  entry("fennel", () => functional("fennel", ["fn","lambda","let","local","global","var","set","if","when","unless","cond","case","and","or","not","while","for","each","do","begin","break","return","quote","unquote","macro","macros","import-macros","require-macros","dofile","load","compile","eval","pick-args","pick-values","..."], { comments: "semi", symbols: true })),
  entry("hylang", () => functional("hylang", ["def","defn","defmacro","setv","let","fn","if","when","unless","cond","case","and","or","not","while","for","do","try","except","finally","raise","return","yield","import","require","quote","quasiquote","unquote","unquote-splicing","with","with-decorator","print","input","len","get","in","is","is-not","not-in","not-is","lambda","apply","map","filter","reduce","range","list","dict","set","tuple","str","int","float","bool","type","instance","class","None","True","False"], { aliases: ["hy"], comments: "semi", symbols: true, extra: [["keyword", /#[A-Za-z_][\w-]*/]] })),
  entry("nu", () => shellLike("nu", ["let","mut","const","def","def-env","alias","export","use","source","hide","if","else","match","for","in","while","loop","break","continue","return","try","catch","do","where","select","sort-by","group-by","each","reduce","filter","map","first","last","get","insert","update","upsert","open","save","to","from","into","lines","split","str","into-int","into-float","into-string","date","format","duration","size","is-empty","is-not-empty","default","compact","flatten","uniq","shuffle","reverse","append","prepend","zip","window","roll","moving-average","histogram","chart","table","grid","tree","debug","print","echo","clear","exit","help","version","plugin","register","metadata","describe","math","random","ansi","input","term","http","url","path","bytes","bit","crypto","hash","base64","gzip","zstd","tar","zip","sqlite","postgres","mysql","redis","mongodb","s3","azure","gcp","aws","k8s","docker","git","gh","npm","cargo","pip","poetry","yarn","pnpm","bun","deno","node","python","ruby","go","rust","java","dotnet","dotnet","jvm","wasm","llvm","qemu","ssh","scp","rsync","curl","wget","dig","nslookup","ping","traceroute","netstat","ss","lsof","ps","top","htop","btop","df","du","free","uname","uptime","who","w","id","groups","chmod","chown","chgrp","umask","sudo","su","systemctl","journalctl","crontab","at","nohup","screen","tmux","vim","nano","emacs","code","sed","awk","grep","rg","ag","find","fd","ls","exa","bat","cat","tac","head","tail","less","more","wc","sort","uniq","cut","paste","tr","tee","xargs","env","export","alias","unalias","history","fc","bind","set","unset","shift","getopts","read","printf","test","true","false","exit","return","break","continue","eval","exec","source","trap","wait","jobs","bg","fg","kill","ulimit","umask","times","pushd","popd","dirs","suspend","logout","declare","typeset","local","readonly","let","mapfile","readarray","compgen","complete","compopt","shopt","caller","coproc","disown","time","select","function"], { aliases: ["nushell"], extra: [["punctuation", /[{}()[\];,]/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /\|>|<\||=>|[=<>!|&+\-*/%]+/]] })),
  entry("moonbit", () => clike("moonbit", ["fn","let","mut","const","struct","enum","trait","impl","type","pub","priv","open","import","as","if","else","match","for","in","while","loop","break","continue","return","raise","try","catch","throw","guard","is","true","false","Int","Int64","UInt","UInt64","Double","Float","Bool","Char","String","Bytes","Array","FixedArray","Map","Option","Result","Iter","Json","derive","test","bench"], { aliases: ["moon"], comments: "c", strings: "c", extra: [["attribute", /#\w+/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+\-*/%]+|->|=>/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("koka", () => clike("koka", ["module","import","as","pub","fun","val","var","type","struct","alias","effect","ctl","fun","if","then","else","elif","match","case","with","return","in","rec","forall","exists","handle","handler","mask","inject","extend","linear","ref","fdiv","open","close","raw","extern","inline","noinline","tail","true","false","nothing","just","int","float","string","bool","char","list","vector","maybe","either","io","net","fs","ui","dom","canvas","css","html","json","xml","time","random","console","debug","trace","unit","forall","some","none","ok","error"], { comments: "c", strings: "c", extra: [["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+\-*/%]+|->|<-|<|>|\/\\|\\\/]/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("roc", () => clike("roc", ["app","module","package","platform","import","exposing","as","main","Task","expect","dbg","if","then","else","when","is","dbg","crash","return","type","alias","opaque","struct","tag","encoding","implements","where","with","has","and","or","not","true","false","Num","Int","Float","Str","List","Dict","Set","Result","Bool","U8","U16","U32","U64","I8","I16","I32","I64","F32","F64","Frac","Natural","Nominal","I128","U128"], { comments: "hash", strings: "c", extra: [["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+\-*/%]+|->|<-|=>|\|>/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("unison", () => clike("unison", ["let","rec","type","ability","structural","unique","if","then","else","match","with","cases","where","use","handle","with","do","return","abort","bug","todo","stop","true","false","Nat","Int","Float","Text","Boolean","List","Vector","Map","Optional","Either","Remote","IO","base","builtin","run","watch","edit","update","add","delete","find","ls","cd","help","exit","quit","load","save","fork","merge","pull","push","clone","branch","checkout","commit","status","log","diff","reset","stash","tag","fetch","remote","config","alias","unalias","test","debug","profile","trace","bench","docs","refactor","rename","extract","inline","move","copy","delete","format","lint","typecheck","compile","build","run","serve","deploy","publish","install","uninstall","upgrade","downgrade","list","show","describe","explain","why","how","what","when","where","who"], { aliases: ["ucm"], comments: "dash", strings: "c", extra: [["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+\-*/%]+|->|<-|=>/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("tact", () => clike("tact", ["contract","trait","struct","message","enum","const","let","fun","init","receive","bounced","get","extends","with","import","from","as","if","else","while","until","repeat","do","foreach","in","return","break","continue","try","catch","throw","new","self","this","true","false","null","Int","Bool","Address","Cell","Slice","Builder","String","StringBuilder","StateInit","State","map","set"], { aliases: ["ton"], comments: "c", strings: "c", extra: [["attribute", /@[A-Za-z_]\w*/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+\-*/%]+/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("func", () => clike("func", ["asm","impure","inline","inline_ref","method_id","noinline","auto_apply","global","const","var","int","cell","slice","builder","tuple","cont","forall","if","ifnot","else","elseif","elseifnot","while","do","until","repeat","return","throw","try","catch","recv_internal","recv_external","get","set","new","true","false","null"], { aliases: ["ton-func"], comments: "c", strings: "c", extra: [["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+\-*/%]+/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("hdl", () => clike("hdl", ["module","endmodule","input","output","inout","wire","reg","logic","integer","real","time","parameter","localparam","assign","always","always_ff","always_comb","always_latch","initial","begin","end","if","else","case","casez","casex","endcase","default","for","while","repeat","forever","fork","join","generate","endgenerate","genvar","function","endfunction","task","endtask","posedge","negedge","or","and","not","nand","nor","xor","xnor","buf","notif0","notif1","bufif0","bufif1","pmos","nmos","cmos","rcmos","tran","tranif0","tranif1","pullup","pulldown","supply0","supply1","tri","triand","trior","tri0","tri1","trireg","wand","wor","signed","unsigned","vectored","scalared","small","medium","large"], { aliases: ["systemverilog", "sv"], comments: "c", strings: "c", extra: [["number", /\b\d+'[sS]?[bBhHdDoO][0-9a-fA-FxXzZ_?]+\b|\b\d+\b/], ["operator", /[=<>!|&+\-*/%]+/], ["punctuation", /[{}()[\];,.:@]/]] })),
  entry("qsharp", () => clike("qsharp", ["namespace","open","import","operation","function","newtype","struct","body","adjoint","controlled","return","if","elif","else","for","in","while","repeat","until","fixup","within","apply","let","mutable","set","using","borrow","fail","failwithin","wfail","new","not","and","or","xor","true","false","One","Zero","Pauli","PauliI","PauliX","PauliY","PauliZ","Qubit","Result","Int","BigInt","Double","String","Bool","Unit","Range","Array","Tuple","Callable","Operation","Function","Adjoint","Controlled"], { aliases: ["qs"], comments: "c", strings: "c", extra: [["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+\-*/%^]+|=>|->/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("vale", () => clike("vale", ["func","struct","interface","impl","class","enum","import","export","use","as","if","else","while","for","foreach","in","match","case","return","break","continue","let","mut","const","true","false","null","int","i8","i16","i32","i64","u8","u16","u32","u64","float","f32","f64","bool","str","String","Array","List","Map","Set","Option","Result","own","borrow","shared","weak","ro","mut","imm","self","this","super"], { comments: "c", strings: "c+backtick", extra: [["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+\-*/%]+|->|=>|::/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("swig", () => clike("swig", ["%module","%include","%import","%define","%enddef","%ifdef","%ifndef","%else","%endif","%typedef","%rename","%ignore","%apply","%clear","%extend","%pragma","%template","%feature","%warnfilter","%newobject","%delobject","%nodefaultctor","%nodefaultdtor","%nspace","%inline","%extern","%insert","%typemap","%exception","%catches","%callback","%constant","%mutable","%readonly","%immutable","%nothread","%threadallow","%threadblock","%thread","%nojava","%javamethodmodifiers","%javainterfaces","%java","%pythoncode","%pythonbegin","%pythonend","%rubycode","%perlcode","%phpcode","%tclcode","%cscode","%callback","%feature","%warn","%error","%echo","%print","%dump","%debug","%option","%runtime","%wrapper","%fragment","%insert","%name","%rename","%types","%varargs","%kwargs","%callback","%constant","%typemaps","%apply","%clear","%extend","%pragma","%template","%feature","%warnfilter","%newobject","%delobject","%nodefaultctor","%nodefaultdtor","%nspace","%inline","%extern","%insert","%typemap","%exception","%catches","%callback","%constant","%mutable","%readonly","%immutable","%nothread","%threadallow","%threadblock","%thread","%nojava","%javamethodmodifiers","%javainterfaces","%java","%pythoncode","%pythonbegin","%pythonend","%rubycode","%perlcode","%phpcode","%tclcode","%cscode"], { comments: "c", strings: "c", extra: [["meta", /%[A-Za-z_]\w*/], ["number", /\b\d+(?:\.\d+)?\b/], ["operator", /[=<>!|&+\-*/%]+/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("avro", () => clike("avro", ["record","enum","array","map","union","fixed","string","bytes","int","long","float","double","boolean","null","namespace","doc","name","fields","type","aliases","default","order","ascending","descending","ignore","logicalType","precision","scale","symbols","items","values","size"], { aliases: ["avsc", "avdl"], comments: "c", strings: "c", extra: [["number", /\b\d+(?:\.\d+)?\b/], ["punctuation", /[{}()[\];,.:]/]] })),
  entry("capnproto", () => clike("capnproto", ["struct","enum","interface","union","group","import","using","const","annotation","extends","in","of","file","@0x","true","false","Void","Bool","Int8","Int16","Int32","Int64","UInt8","UInt16","UInt32","UInt64","Float32","Float64","Text","Data","List","AnyPointer","Capability","List","Set"], { aliases: ["capnp"], comments: "c", strings: "c", extra: [["number", /\b\d+(?:\.\d+)?\b|@0x[0-9a-fA-F]+/], ["punctuation", /[{}()[\];,.:=@]/]] })),
  entry("flatbuffers", () => clike("flatbuffers", ["namespace","table","struct","enum","union","root_type","file_identifier","file_extension","include","attribute","rpc_service","true","false","bool","byte","ubyte","short","ushort","int","uint","long","ulong","float","double","string","int8","uint8","int16","uint16","int32","uint32","int64","uint64","float32","float64"], { aliases: ["fbs"], comments: "c", strings: "c", extra: [["attribute", /\([A-Za-z_]\w*/], ["number", /\b\d+(?:\.\d+)?\b/], ["punctuation", /[{}()[\];,.:=]/]] })),
  entry("smithy", () => clike("smithy", ["namespace","use","import","service","operation","resource","structure","union","enum","list","map","set","blob","boolean","byte","short","integer","long","float","double","bigInteger","bigDecimal","string","timestamp","document","unit","primitive","apply","metadata","trait","annotations","errors","input","output","readonly","idempotent","idempotencyToken","http","httpLabel","httpQuery","httpHeader","httpPayload","httpError","required","pattern","range","length","min","max","default","examples","documentation","tags","title","deprecated","since","examples","retryable","throttling","paginated","streaming","event","events","sparse","uniqueItems","enumValue","value","aliases","target","member","key","value","smithy","api","version","signatureVersion","protocol","uri","method","code","headers","prefix","query","label","payload","mediaType","bind","jsonName","xmlName","xmlAttribute","xmlNamespace","xmlFlattened","xmlWrapped","flattened","streaming","requiresLength","hostLabel","httpChecksumRequired","httpChecksumAlgorithm","httpQueryParams","httpResponseCode","httpBind","httpPrefixHeaders","httpQueryError","httpResponseCode","httpLabel","httpQuery","httpHeader","httpPayload","httpError","httpChecksum","auth","optionalAuth","unsignedPayload","endpoint","hostPrefix","staticContextParams","contextParam","clientContextParams","environmentId","protocol","xmlNamespace","xmlAttribute","xmlFlattened","xmlWrapped","jsonName","timestampFormat","requiresLength","hostLabel","httpChecksumRequired","httpChecksumAlgorithm","httpQueryParams","httpResponseCode","httpBind","httpPrefixHeaders","httpQueryError","httpResponseCode"], { aliases: ["smithy-idl"], comments: "c", strings: "c", extra: [["attribute", /@[A-Za-z_][\w.]*/], ["number", /\b\d+(?:\.\d+)?\b/], ["punctuation", /[{}()[\];,.:=]/]] })),
  entry("openapi", () => ({ id: "openapi", aliases: ["swagger", "oas"], rules: [
    { scope: "key", pattern: /"(?:openapi|info|paths|components|schemas|responses|parameters|requestBody|security|tags|servers|externalDocs|operationId|summary|description|required|type|format|items|properties|enum|default|example|examples|nullable|deprecated|readOnly|writeOnly|minimum|maximum|minLength|maxLength|pattern|uniqueItems|minItems|maxItems|multipleOf|exclusiveMinimum|exclusiveMaximum|discriminator|allOf|anyOf|oneOf|not|\$ref|\$defs|content|application\/json|text\/plain|multipart\/form-data|application\/x-www-form-urlencoded|schema|status|headers|links|callbacks|encoding|securitySchemes|apiKey|http|oauth2|openIdConnect|bearer|flows|scopes|authorizationUrl|tokenUrl|refreshUrl|url|variables|enum|contact|license|termsOfService|version|title|operationRef|parameters|requestBody|responses|callbacks|deprecated|servers|externalDocs|security|tags)"(?=\s*:)/ },
    { scope: "string", pattern: /"(?:[^"\\]|\\.)*"/ },
    { scope: "number", pattern: /\b\d+(?:\.\d+)?\b/ },
    { scope: "constant", pattern: /\b(?:true|false|null)\b/ },
    { scope: "punctuation", pattern: /[{}[\]:,]/ },
  ] })),
  entry("asyncapi", () => ({ id: "asyncapi", aliases: ["asyncapi-spec"], rules: [
    { scope: "key", pattern: /"(?:asyncapi|info|channels|components|messages|schemas|operations|parameters|bindings|servers|security|tags|externalDocs|defaultContentType|contentType|headers|payload|traits|message|messageId|name|summary|description|title|version|contact|license|termsOfService|operationId|action|send|receive|publish|subscribe|address|protocol|host|pathname|url|variables|enum|default|examples|example|schema|format|type|items|properties|required|ref|\$ref)"(?=\s*:)/ },
    { scope: "string", pattern: /"(?:[^"\\]|\\.)*"/ },
    { scope: "number", pattern: /\b\d+(?:\.\d+)?\b/ },
    { scope: "constant", pattern: /\b(?:true|false|null)\b/ },
    { scope: "punctuation", pattern: /[{}[\]:,]/ },
  ] })),
  entry("jsonl", () => ({ id: "jsonl", aliases: ["ndjson", "jsonlines"], rules: [
    { scope: "key", pattern: /"(?:[^"\\]|\\.)*"(?=\s*:)/ },
    { scope: "string", pattern: /"(?:[^"\\]|\\.)*"/ },
    { scope: "number", pattern: /-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/ },
    { scope: "constant", pattern: /\b(?:true|false|null)\b/ },
    { scope: "punctuation", pattern: /[{}[\]:,]/ },
  ] })),
];

/** Static alias index so aliases resolve without building any grammar. */
export const LANGUAGE_ALIASES: Record<string, string[]> = {
  "csharp": ["cs","c#"],
  "objectivec": ["objc","objective-c"],
  "dart": ["dartlang"],
  "groovy": ["gradle"],
  "d": [],
  "zig": ["ziglang"],
  "nim": ["nimrod"],
  "crystal": ["cr"],
  "solidity": ["sol"],
  "verilog": ["v"],
  "vhdl": [],
  "fortran": ["f90","f95","f03"],
  "pascal": ["delphi","objectpascal"],
  "ada": [],
  "cobol": [],
  "matlab": ["octave"],
  "gdscript": ["gd"],
  "applescript": [],
  "visualbasic": ["vb","vbnet"],
  "fsharp": ["fs","f#"],
  "clojure": ["clj","cljs","edn"],
  "scheme": ["scm","racket"],
  "commonlisp": ["lisp","cl","elisp","emacs-lisp"],
  "erlang": ["erl"],
  "elm": ["elm-lang"],
  "ocaml": ["ml"],
  "prolog": [],
  "smalltalk": ["st"],
  "tcl": ["tk"],
  "awk": ["gawk","mawk"],
  "powershell": ["ps1","pwsh"],
  "fish": [],
  "zsh": ["bash","sh","ksh"],
  "batch": ["bat","cmd"],
  "vim": ["vimscript","viml"],
  "nix": [],
  "starlark": ["bazel","bzl"],
  "coffeescript": ["coffee"],
  "ini": ["cfg","conf","editorconfig"],
  "properties": ["props"],
  "dotenv": ["env"],
  "nginx": ["nginxconf"],
  "apache": ["httpd"],
  "hcl": ["terraform","tf","tfvars"],
  "graphql": ["gql"],
  "protobuf": ["proto","proto3"],
  "thrift": [],
  "cue": [],
  "jsonnet": [],
  "rego": ["opa"],
  "csv": ["tsv"],
  "diff": ["patch"],
  "http": ["http-request"],
  "log": ["logs"],
  "scss": ["sass"],
  "less": [],
  "vue": ["vuejs","svelte"],
  "handlebars": ["hbs","mustache"],
  "jinja": ["jinja2","liquid","twig","nunjucks"],
  "pug": ["jade"],
  "razor": ["cshtml","blazor"],
  "sparql": ["rdf","sparqlql"],
  "cypher": ["neo4j"],
  "plsql": ["oracle","tsql","mysql","postgresql","postgres","sqlite3","hive"],
  "mongodb": ["mongo","mongosh"],
  "x86asm": ["asm","nasm","gas","s"],
  "wat": ["wasm","webassembly"],
  "llvm": ["ir","ll"],
  "makefile": ["make","mk"],
  "cmake": [],
  "puppet": [],
  "nunjucks": [],
  "latex": ["tex","sty","cls","bibtex"],
  "rst": ["restructuredtext"],
  "asciidoc": ["adoc"],
  "org": ["orgmode"],
  "mermaid": ["mmd"],
  "plantuml": ["puml"],
  "racket": [],
  "idris": [],
  "lean": ["lean4"],
  "coq": [],
  "forth": [],
  "factor": [],
  "wolfram": ["mathematica","wl","mma"],
  "sas": [],
  "stata": ["do"],
  "abap": [],
  "apex": ["sfdc"],
  "move": ["aptos","sui"],
  "cairo": [],
  "vyper": [],
  "gleam": [],
  "odin": [],
  "hare": [],
  "v": ["vlang"],
  "carbon": [],
  "mojo": [],
  "sqlplus": [],
  "ipynb": ["jupyter","notebook"],
  "srt": ["subrip","vtt"],
  "dot": ["graphviz","gv"],
  "systemd": ["unit","service"],
  "desktop": ["desktop-entry","ini-desktop"],
  "gitconfig": ["gitignore","gitattributes","gitmodules"],
  "requirements": ["pip-requirements","constraints"],
  "sbt": [],
  "cabal": [],
  "slim": ["slimrb"],
  "haml": ["hamlrb"],
  "erb": ["eruby","rhtml"],
  "beef": ["beeflang"],
  "wren": [],
  "jai": [],
  "janet": [],
  "fennel": [],
  "hylang": ["hy"],
  "nu": ["nushell"],
  "moonbit": ["moon"],
  "koka": [],
  "roc": [],
  "unison": ["ucm"],
  "tact": ["ton"],
  "func": ["ton-func"],
  "hdl": ["systemverilog","sv"],
  "qsharp": ["qs"],
  "vale": [],
  "swig": [],
  "avro": ["avsc","avdl"],
  "capnproto": ["capnp"],
  "flatbuffers": ["fbs"],
  "smithy": ["smithy-idl"],
  "openapi": ["swagger","oas"],
  "asyncapi": ["asyncapi-spec"],
  "jsonl": ["ndjson","jsonlines"],
};
