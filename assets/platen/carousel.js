/* ==========================================================================
   carousel.js: the screenshot carousel on the Platen Reader page.

   Each slide is a pair (iPhone and Mac) that changes together. Items carry
   data-slide="N"; the one showing has .is-active. The dots in the nav set
   how many slides there are.

   It goes round once by itself, then stops: a video slide moves on when
   its videos have played through once, a still one after 5 seconds
   (STILL_MS), and when it's back on the first slide it stays there, its
   videos looping. Once someone flips it (the arrows, a dot, a swipe, or
   the left and right arrow keys once it has focus), it stops moving on its
   own too. It also holds still while the pointer is over it or something
   in it has focus, while it's off screen or the tab is hidden, and always
   for readers who have asked for reduced motion.

   Videos have no controls. A slide's videos start together, and once all
   of them have finished they restart together, so a pair stays in step
   even when one is shorter. They play only while their slide is showing
   and the carousel is on screen. If the reader has asked for reduced
   motion, they don't play at all and show their first frame.
   ========================================================================== */

(function () {
	"use strict";

	var root = document.querySelector(".platen-carousel");
	if (!root) return;

	var dots = Array.prototype.slice.call(root.querySelectorAll(".platen-carousel-dots button"));
	var count = dots.length;
	var current = 0;
	var onScreen = true;
	var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
	var STILL_MS = 5000;
	var autoAdvance = true;   // until it has gone round once, or someone flips it
	var held = false;         // pointer over it, or focus inside it
	var timer = null;

	function items(n) {
		return Array.prototype.slice.call(root.querySelectorAll('[data-slide="' + n + '"]'));
	}

	// A slide's videos that are showing: on phones the Mac frame is hidden,
	// and its video is left out so the iPhone one never waits for it.
	function videos(n) {
		return items(n).filter(function (el) {
			return el.tagName === "VIDEO" && el.offsetParent !== null;
		});
	}

	function canPlay() {
		return onScreen && !document.hidden && !reduceMotion.matches;
	}

	// Start a slide's videos from the beginning, together.
	//
	// Call play() straight away rather than waiting for the videos to load:
	// Safari on iPhone doesn't fetch a video until it's asked to play, so
	// waiting would mean waiting for ever. And only rewind a video that
	// isn't already at the start, because Safari hides the poster after a
	// rewind, leaving the frame blank until the video arrives.
	function playFromStart(n) {
		var vids = videos(n);
		if (!vids.length || !canPlay()) return;
		vids.forEach(function (v) {
			v.pause();
			if (v.currentTime !== 0) v.currentTime = 0;
		});
		vids.forEach(function (v) {
			var p = v.play();
			if (p && p.catch) p.catch(function () {});   // e.g. Low Power Mode: the poster stays
		});
	}

	function pauseAll() {
		Array.prototype.forEach.call(root.querySelectorAll("video"), function (v) { v.pause(); });
	}

	function show(n) {
		n = (n + count) % count;
		if (n === current) return;
		items(current).forEach(function (el) {
			el.classList.remove("is-active");
			el.setAttribute("aria-hidden", "true");
		});
		items(n).forEach(function (el) {
			el.classList.add("is-active");
			el.removeAttribute("aria-hidden");
		});
		dots.forEach(function (d, i) {
			if (i === n) d.setAttribute("aria-current", "true");
			else d.removeAttribute("aria-current");
		});
		pauseAll();
		current = n;
		playFromStart(n);
		schedule();
	}

	function canAdvance() {
		return autoAdvance && !held && canPlay();
	}

	// Move on by itself. Arriving back at the first slide ends the tour.
	function advance() {
		var next = (current + 1) % count;
		if (next === 0) autoAdvance = false;
		show(next);
	}

	// A still slide counts down to the next, from the start, whenever the
	// slide changes or the carousel can move again. A video slide has no
	// countdown: it moves on when its videos end (below).
	function schedule() {
		clearTimeout(timer);
		timer = null;
		if (!canAdvance() || videos(current).length) return;
		timer = setTimeout(advance, STILL_MS);
	}

	// Someone flipped it: from now on it moves only when they do.
	function flip(n) {
		autoAdvance = false;
		clearTimeout(timer);
		show(n);
	}

	// When every video on the showing slide has ended, move on (on the
	// first time round), or else play them all again.
	Array.prototype.forEach.call(root.querySelectorAll("video"), function (v) {
		v.addEventListener("ended", function () {
			var n = Number(v.getAttribute("data-slide"));
			if (n !== current) return;
			if (!videos(n).every(function (x) { return x.ended; })) return;
			if (canAdvance()) advance();
			else playFromStart(n);
		});
	});

	root.querySelector(".platen-carousel-prev").addEventListener("click", function () { flip(current - 1); });
	root.querySelector(".platen-carousel-next").addEventListener("click", function () { flip(current + 1); });
	dots.forEach(function (d, i) {
		d.addEventListener("click", function () { flip(i); });
	});

	root.addEventListener("keydown", function (e) {
		if (e.key === "ArrowLeft") { flip(current - 1); e.preventDefault(); }
		if (e.key === "ArrowRight") { flip(current + 1); e.preventDefault(); }
	});

	// Swipe left or right on the screenshots.
	var shots = root.querySelector(".platen-shots");
	var startX = null, startY = null;
	shots.addEventListener("touchstart", function (e) {
		startX = e.touches[0].clientX;
		startY = e.touches[0].clientY;
	}, { passive: true });
	shots.addEventListener("touchend", function (e) {
		if (startX === null) return;
		var dx = e.changedTouches[0].clientX - startX;
		var dy = e.changedTouches[0].clientY - startY;
		startX = null;
		if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) flip(current + (dx < 0 ? 1 : -1));
	}, { passive: true });

	// Pause while the carousel is off screen or the tab is hidden; pick up
	// from the start when it's back.
	function resume() {
		if (canPlay()) playFromStart(current);
		else pauseAll();
		schedule();
	}

	// Hold still while someone is looking closely or using the controls.
	function hold(on) {
		held = on;
		schedule();
	}
	root.addEventListener("mouseenter", function () { hold(true); });
	root.addEventListener("mouseleave", function () { hold(root.contains(document.activeElement)); });
	root.addEventListener("focusin", function () { hold(true); });
	root.addEventListener("focusout", function (e) {
		if (!root.contains(e.relatedTarget)) hold(root.matches(":hover"));
	});
	if ("IntersectionObserver" in window) {
		new IntersectionObserver(function (entries) {
			onScreen = entries[0].isIntersecting;
			resume();
		}, { threshold: 0.25 }).observe(shots);
	}
	document.addEventListener("visibilitychange", resume);

	// The stills are lazy-loaded, so the page itself loads first. Once it
	// has, fetch the ones in frames that are showing (not the Mac frame on
	// phones), so each is ready before its slide comes round.
	window.addEventListener("load", function () {
		Array.prototype.forEach.call(root.querySelectorAll("img.platen-slide"), function (img) {
			if (img.offsetParent !== null) img.loading = "eager";
		});
	});
	if (reduceMotion.addEventListener) reduceMotion.addEventListener("change", resume);

	resume();
})();
