---
title: "Introducing tinybrowser"
description: "Introducing tinybrowser! It's a pretty tiny browser."
createdAt: "2026-11-30"
tags: ["browser", "rust", "ai"]
published: false
---

I built tinybrowser. It's a pretty tiny browser. As of this writing, it's around 19 megabytes (Linux), which to me is pretty tiny. [Try it in your browser](https://tinybrowser.ericc.ch/demo).

<details>
<summary>Credits (tinybrowser wouldn't exist without them)</summary>

Firefox, Chromium: Mature, open source browser engines. I referenced their code, architectural decisions, and used them as the WPT pass goal.

Servo crates (Stylo, html5ever, etc.), Blitz, QuickJS-ng: The major components that I use to build tinybrowser. What I did is more or less just gluing them together.

Kitesurf, Obscura: The Kitesurf launch blog inspired me to try to make my own browser. Obscura showed me that it's definitely possible for an individual to do it (I assume whoever made it is an individual), and heck, tinybrowser originally was a fork of Obscura (yes originally, not anymore).

And so many other dependencies, references, and resources that I'll try to list as best as I can in [`CREDITS.md`](https://github.com/tinybrowser-dev/tinybrowser/blob/main/CREDITS.md).

Also shoutout to:

- My girlfriend who's keeping me sane during these crazy times
- [Nick Miller](https://x.com/nickwm) for blessing me with Cursor credits earlier this year in Cursor Cafe Jakarta
- Anomaly for [rebase.tv](https://app.rebase.tv/), they basically gave me free OpenCode Go for months

</details>

## The Motivation

So many things caused this to happen.

First, I always feel like I'm behind. I look at systems engineers. These guys know how to utilize low-level languages perfectly. They're awesome. I always feel like I'm stuck as a web dev. Even as a web dev, I was never that good. For example, what I would consider good are: the core React team, someone at Cloudflare/Vercel, etc.

That made me want to learn Rust for so long, yet I always fail. The way I learn stuff is usually by building a concrete and actually useful project for my own use case. As I said before, I'm a web dev. And to me it feels like I can just accomplish 99% of my project ideas using just the web platform.

For example, I tried making a set of desktop widgets once with Bun + OpenTUI, which worked! But the thing here was I didn't really push myself enough. I was satisfied with it just working and never looked back. I wasn't determined enough to get every single drop of performance, to have better D-Bus bindings, to have better integration with my DE, etc.

Then Theo gave a [talk at AI Engineer](https://youtu.be/xUnRQ9vLXxo):

> You're not going to see the benefits going forward if you're not pushing the model further. You're not pushing yourself further with what you're building.

> It sounds stupid, but I'm gonna be real. If your idea doesn't feel stupid, it's cause your idea's not big enough

<lite-youtube videoid="xUnRQ9vLXxo" videotitle="Theo Browne at AI Engineer" nocookie posterquality="maxresdefault"></lite-youtube>

What used to be a startup can now just be a side project. Some can even be a markdown file.

And lastly, I also tried out Hermes at the time, on the free OCI tier box. My setup used Camoufox and I can say that 1 vCPU, 1 GB RAM box was begging for its life. And actual lastly lastly, I also tried using Termux + Pi on my phone. This setup sucked even more because what browser am I supposed to use inside of Termux??

And then Kitesurf was announced. I discovered Obscura and then etc etc then of course the only logical step was to make my own browser.

## How I made it

Let me make myself clear again: I completely suck ass at Rust, let alone browser engineering.

But I had a completely flawless plan:

- Fork Obscura
- Understand how it works
- Tell OpenCode to make it faster and smaller and make it run on my phone
- ???
- Profit

And it didn't work at all.

I tried having OpenCode explain the Obscura codebase and my brain can't handle it.
Smarter AI didn't really make my slow brain learn faster.

Like, I don't know why the crates are laid out like this, I don't know how the verification loop is set up, I don't know the architecture, etc.
Which sounds like I can just ask my agent these questions, and I did. But my brain wasn't brain-ing for some reason.

I mean, I don't even know how Rust works. Learning Rust + learning browser engineering + understanding the existing codebase is just too much for my brain at once.
So I say, fuck it, let's just learn how to drive agents in a codebase, from scratch, that I won't have 100% understanding of (again Theo reference), but at least I grow with it, that way I at least have some sense of what where why things are.

Fortunately, people have already made other better browsers. And browsers are one of the most used pieces of software on planet Earth, probably (I don't have any numbers). You know what that means? Browsers have a shitload of tests! And you know what's the most important stuff for agentic development™? Verification loop! In other words, tests!!!

There's this thing called WPT (Web Platform Tests), basically a ton of tests for browsers (also there's test262 for JS engines).

![The web-platform-tests dashboard, showing pass counts for Chrome, Edge, Firefox and Safari](./wpt_fyi.png)
FYI, you can see [tinybrowser WPT results](https://tinybrowser.ericc.ch/wpt/) on the tinybrowser website.

Plus the other protocols that I want to implement also have test suites. CDP, WebDriver, Playwright. They all have test suites. Theoretically, if you give the agent the test suites, it can just hill climb all the way until 100% conformance.

## But How Can It Be So Tiny?

You wanna see some engineering tricks?
Unfortunately there aren't that many tricks here.
Because most of the tricks are done by [Fabrice Bellard](https://bellard.org/) and Charlie Gordon (who created QuickJS), and the [QuickJS-ng](https://quickjs-ng.github.io/quickjs/) team.

Basically using QuickJS-ng alone instead of V8/JSC reduces the size by this much:

![Stripped Linux x86_64 binary sizes: SpiderMonkey 46.2 MB, JavaScriptCore 39.3 MB, V8 33.5 MB, the whole tinybrowser at 19.1 MB, QuickJS-ng 1.7 MB](./js_engine_size.svg)

### ICU

> ICU is a mature, widely used set of C/C++ and Java libraries providing Unicode and Globalization support for software applications

Basically, the `Intl` API.
But it's also hella big.

Yes, we can selectively enable features and languages, but the original libicu / ICU4C is monolithic by design.

Of course, I had my agent research more about this, and it found ICU4X, the newer Rust rewrite! It's more modular by design, at least that's my understanding.

Yes even on the original `libicu` you can pick and choose features and languages, but ICU4X can apparently deduplicate locale data (which makes it way smaller).

I mean, if you look at their GitHub readme

> The design goals of ICU4X are:
>
> - Small and modular code
> - Pluggable locale data
> - Availability and ease of use in multiple programming languages
> - Written by internationalization experts to encourage best practices

Literally the first point is to be small. This is a perfect fit for tinybrowser.

But still, in order to be actually "tiny" by my arbitrary metric, we have to pick which features and locales to include.
How to decide? What to pick?

For which features to pick, I (my agent) took a look at [Chrome Platform Status](https://chromestatus.com/metrics/feature/popularity) and, funnily enough, the [@formatjs polyfills npm download stats](https://www.npmjs.com/search?page=0&q=%40formatjs&sortBy=downloads_monthly).
Yes, I had my agent research which FormatJS polyfill is the most downloaded (in my head more downloads = more used).

There's no real target or threshold though for features. I started with the most used ones (`NumberFormat` and `DateTimeFormat` for now) and skipped the big ones (looking at you `Intl.Segmenter`). You can see which features I ended up picking in [`intl.rs`](https://github.com/tinybrowser-dev/tinybrowser/blob/main/crates/renderer/src/js/intl.rs).

But Erick, isn't that just regular Rust code?

YES AND THAT'S WHAT'S GREAT ABOUT ICU4X.

`--markers-for-bin` BABYYYYY.

ICU4X has a tool that inspects your built binary and only packs the locale data you're actually using!

![A cheering man with a "TECNOLOGIA" caption](./ptkfans-technologia.webp)

As for which languages to pick, we can take a look at:

- [W3Techs content language statistics](https://w3techs.com/technologies/overview/content_language)
- [Common Crawl language statistics](https://commoncrawl.github.io/cc-crawl-statistics/plots/languages)

Looking at both lists, I came up with the top 5+2.

- en-US (English US)
- es-ES (Spanish)
- de-DE (German)
- ja-JP (Japanese)
- fr-FR (French)
- zh-CN (Chinese, bonus)
- ko-KR (Korean, bonus)

Why the bonus, you ask?

We have to talk about `Intl.Segmenter` first. Chinese and Japanese don't have spaces between words.
So `Intl.Segmenter` needs some kind of dictionary in order to be able to tell where to break words.

This dictionary is shared between Chinese and Japanese, since they share many characters. So even if we only add Japanese, we still need that whole dictionary. Adding Chinese is basically free.

BUT

tinybrowser doesn't actually use ICU4X for `Intl.Segmenter` yet. So adding Chinese isn't actually free, and everything I've said before doesn't really matter until I actually implement proper `Intl.Segmenter`. Sorry.

As for Korean, it's just for the vibes.

Why did I skip Russian? I was blind and wasn't looking at the list properly and I just caught it when writing this blog post, so yeah.
Yet Korean is in the list instead of Russian :)

![ICU locale data size on disk: full ICU4C at 33.1 MB, Chromium's ICU4C web subset at 10.7 MB, full ICU4X at 8.4 MB, and tinybrowser's 7 locales and 2 Intl APIs at 125.4 KB](./icu_data_size.svg)

### Unwind Tables

Ever heard about it? Cause I sure as hell had never heard of it before working on tinybrowser.

When Rust panics, it can have 2 different behaviors depending on what you pick:

1. Throw everything out the window immediately, print the error message + location, done. This is called `abort`.
2. Run the unwinding mechanism before quitting by walking back up the panicked call stack (mostly just `Drop`). This requires extra data about what to run during the unwind process, fittingly called the unwind tables. This behavior is called `unwind`.

You can probably guess which one is used for tinybrowser.
Yes, of course it's abort. But it doesn't stop there.

- QuickJS-ng is compiled by the C compiler, so it still emits its own unwind tables.
- `rustc` emits the unwind table even though we are using abort
- Prebuilt `std` also contains the table

For QuickJS-ng, the solution is pretty straightforward. We just have to tweak the C compiler flags.

As for the other two, the first approach I tried was to strip the unwind tables from the release binary using `objcopy`.
But this just adds complexity to the release workflow, and my agent wrote the whole script.
I have no idea how it works at all.

```bash
#!/usr/bin/env bash
# not gonna lie this seemed way more complex back then
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

cargo build --release --bin tinybrowser
BIN="$(tools/binary-path --release)"

sections=()
if readelf -S --wide "$BIN" | grep -qw "\.eh_frame_hdr"; then
  sections+=(--remove-section=.eh_frame_hdr)
fi
if readelf -S --wide "$BIN" | grep -qw "\.eh_frame"; then
  sections+=(--remove-section=.eh_frame)
fi

before=$(stat -c%s "$BIN")
if ((${#sections[@]} == 0)); then
  printf '%s: %s bytes (nothing to remove)\n' "$BIN" "$before"
  exit 0
fi

tmp="$BIN.release.$$"
trap 'rm -f "$tmp"' EXIT
cp -p "$BIN" "$tmp"
objcopy "${sections[@]}" "$tmp"
"$tmp" --version >/dev/null
mv -f "$tmp" "$BIN"
after=$(stat -c%s "$BIN")
printf '%s: %s -> %s bytes\n' "$BIN" "$before" "$after"
```

So I had my agent look more into it and found out that:

- Rust nightly allows us to build `std` from source so it won't have the table in it.
- Rust nightly allows us to put `force-unwind-tables=no` inside `[profile.release]` via `profile-rustflags`, which means there's no need for post-link surgery anymore (as opposed to a single global config affecting both debug and release builds).

As you can see, the saner, simpler solution is to just migrate to Rust nightly. Surely this won't have any consequences at all.

![Static Linux release binary size (v0.0.8): from panic = "unwind" at 24.01 MB down to 19.20 MB shipped with nightly build-std (and 18.14 MB with immediate-abort, which was reverted because it dropped crash logs)](./unwind_binary_size.svg)

### Codegen Bloat

Do you like generics? I sure do.
I like TypeScript generics, yeah, they're great.
but what about Rust?

let's say you write this TypeScript.

```typescript
function identity<T>(x: T): T {
  return x;
}

identity(123);
identity("hello");
identity(true);
```

you compile it to JS, and it'll look like this.

```javascript
function identity(x) {
  return x;
}

identity(123);
identity("hello");
identity(true);
```

Nothing's weird, right? A single function compiled into a single function.
But now if I write something similar in Rust.

```rust
fn identity<T>(x: T) -> T {
    x
}

fn main() {
    identity(123_i32);
    identity("hello");
    identity(true);
}
```

and now compile it (conceptually).

```rust
fn identity_i32(x: i32) -> i32 {
    x
}
fn identity_str(x: &str) -> &str {
    x
}
fn identity_bool(x: bool) -> bool {
    x
}

fn main() {
    identity_i32(123);
    identity_str("hello");
    identity_bool(true);
}
```

It bloats the compiled binary!!!
This is called monomorphization.

Usually not really a concern, but here in tinybrowser we're committed to produce the smallest binary known to mankind.

And I know comparing it with TypeScript isn't fair at all. This is just to give you (me) some ideas on how it actually works.

Rust does this for a reason: it's faster to have a specialized copy for each type (monomorphize) as opposed to reading a pointer then calling the correct function for the type.
TypeScript doesn't care about runtime at all since it's all just JavaScript. So the compiler can just strip the generic types and call it a day.

Why does this matter?

Registering a method using `rquickjs` looks something like this

```rust
// Simplified signature in rquickjs:
pub fn new_native<F: NativeFunc>(ctx: Ctx, f: F) -> Result<Function>

// Registering methods with closures = a brand-new type `F` every time:
Function::new_native(ctx, |args| set_attribute(args));    // Closure #1
Function::new_native(ctx, |args| get_attribute(args));    // Closure #2
Function::new_native(ctx, |args| remove_attribute(args)); // Closure #3
```

Which, as you can see, is a generic over `F`.
There are tens or hundreds of Web APIs.
So yeah, it kinda adds up.

So the solution here, cooked up by me and my agent, is this.

```rust
struct HostCall {
    dispatch: fn(Operation, &Params) -> Result<Value>,
    operation: Operation, // just an index: 0, 1, 2, 3...
}

impl NativeFunc for HostCall {
    fn call(&self, params: Params) -> Result<Value> {
        (self.dispatch)(self.operation, &params)
    }
}

// Now EVERY DOM method registers the exact same Rust type (simplified):
Function::new_native(ctx, HostCall { dispatch: element::dispatch, operation: Operation(0) });
Function::new_native(ctx, HostCall { dispatch: element::dispatch, operation: Operation(1) });
```

Every registration now uses the same `HostCall { dispatch, operation }` struct. Which means all of them are the same type: `Function::new_native<HostCall>`. (There's also something about funnels and `CEReactions` which I swear I understood about it when I worked on it but I don't anymore and I just wanna get this blog out god please)

But that's not the only codegen bloat, folks.

There are 2 other smaller things that I did to further reduce the size related to codegen.

First is `#[inline(never)]`. The compiler loves inlining functions, which in general makes a program run faster (less indirection).

```rust
// What you write:
fn install_interface(name: &str, members: &[Member]) {
    // ...6 lines of prototype setup (~590 bytes compiled)...
}

fn install_all() {
    install_interface("Element", ELEMENT_MEMBERS);
    install_interface("Document", DOCUMENT_MEMBERS);
    install_interface("HTMLInputElement", INPUT_MEMBERS);
}

// What LLVM compiles it into when it inlines:
fn install_all() {
    // ...full 590 bytes copy-pasted for Element...
    // ...full 590 bytes copy-pasted for Document...
    // ...full 590 bytes copy-pasted for HTMLInputElement...
    // (repeated 90 times: ~47 KB of duplicated glue, bringing the install family to ~183 KB total!)
}
```

But again in tinybrowser we condemn this kind of stuff so BE GONE INLINING.

Second thing, I used `serde_json` for internal IPC. This is, again, all typical and ok. But the way `serde` + `serde_json` works is, for each serializable type, it generates a serializer and parser. For internal IPC between browser and renderer, I don't really need JSON anyway. So I switched to `postcard` instead.

And to make the difference between them clearer, I'm just gonna show you an illustration again.

Say we have this original code:

```rust
#[derive(Deserialize)]
enum Command {
    Navigate { url: String, reload: bool },
    Close,
}
```

Using `serde_json`, it (roughly, for illustrative purposes) compiles down to this:

```rust
fn deserialize_command_json(bytes: &[u8]) -> Result<Command> {
    let (mut url, mut reload) = (None, None);
    while let Some(key) = next_json_key(bytes)? {
        match key {
            "url" => {
                if url.is_some() { return Err("duplicate field `url`"); }
                url = Some(parse_and_unescape_json_string(bytes)?);
            }
            "reload" => {
                if reload.is_some() { return Err("duplicate field `reload`"); }
                reload = Some(parse_json_bool(bytes)?);
            }
            _ => skip_unknown_json_value(bytes)?,
        }
    }
    Ok(Command::Navigate {
        url: url.ok_or("missing field `url`")?,
        reload: reload.ok_or("missing field `reload`")?,
    })
}
```

Meanwhile using `postcard`:

```rust
fn deserialize_command_postcard(bytes: &[u8]) -> Result<Command> {
    match read_varint(bytes)? {
        0 => {
            let url = read_len_prefixed_utf8(bytes)?;
            let reload = read_bool_byte(bytes)?;
            Ok(Command::Navigate { url, reload })
        }
        1 => Ok(Command::Close),
        _ => Err("invalid variant"),
    }
}
```

And all that codegen stuff boils down to (measured on the old dynamically linked Linux build):

![Release binary size on an earlier dynamically-linked Linux build at each codegen cut: ~11.25 MB baseline down to 10.94 MB after the WebIDL, postcard, and inline(never) fixes](./codegen_bloat.svg)

Damn that does almost nothing.

### And Other Small Stuff

Some other compiler flags which I genuinely cannot remember. But I asked my agent to research and find out about optimal compiler flags. Which I did understand at the time, but I've already forgotten.

Also I (my agent) wrote a `tiny-skia` backend for `anyrender` (the rendering abstraction used by Blitz).
But then Blitz upstream also added the same thing along the way so I nuked mine.

All that adds up to about a 19 MB single binary on Linux.
Which I'm pretty proud of.
And also achieved without binary packing / compressing / UPX.

There is still a lot more to trim, I'm pretty sure.
But I have a stupid brain and I don't have the time (yet) nor the tokens (yet), so imma stop here for now.

## WEE WOO EXPERIMENTAL WARNING

tinybrowser is very much still experimental. I'm still learning about browser development and Rust in general, so this is not meant to be used in production just yet.

- No JIT (JavaScript runs on QuickJS-ng)
- Headless one-shot rendering only
- No Service Workers and other Web APIs that I haven't even checked yet
- No out of process iframe (OOPIF) isolation yet
- OS sandboxing is theoretically there (Landlock + seccomp-BPF on Linux, Seatbelt on macOS, Job Object + Low Integrity + process mitigations on Windows), but tinybrowser only has 1 user as of now, so it's not battle-tested.

## Closing

If you want to try it out, you can check out the [WASM demo](https://tinybrowser.ericc.ch/demo) or tell your agent to install it, point it to https://tinybrowser.ericc.ch/ and it'll figure out the rest. If you find any issues (you will), please file them on GitHub and I'll get it fixed.

Thanks for reading!
Know that I appreciate it because I suck at writing and you managed to survive til the end of the post :)
