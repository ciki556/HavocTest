// The layered ribbon backdrop from the home and profile pages, inserted into
// the pages that don't carry it in their own markup. Purely decorative, so
// building it here keeps the same 40 lines of SVG out of every file.
(function () {
    const RIBBONS = `
        <svg viewBox="0 0 900 1000" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
            <defs>
                <linearGradient id="rbFold1" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stop-color="#6c706e" />
                    <stop offset="60%" stop-color="#3f4342" />
                    <stop offset="100%" stop-color="#2b2e2d" />
                </linearGradient>
                <linearGradient id="rbFold2" x1="0" y1="0" x2="0.8" y2="1">
                    <stop offset="0%" stop-color="#2a2c2b" />
                    <stop offset="100%" stop-color="#101010" />
                </linearGradient>
                <linearGradient id="rbFoldTan" x1="0" y1="0" x2="0.4" y2="1">
                    <stop offset="0%" stop-color="#e2cdb6" />
                    <stop offset="45%" stop-color="#b09581" />
                    <stop offset="100%" stop-color="#8a7161" />
                </linearGradient>
                <linearGradient id="rbFold3" x1="0.2" y1="0" x2="1" y2="1">
                    <stop offset="0%" stop-color="#1d1f1e" />
                    <stop offset="100%" stop-color="#050505" />
                </linearGradient>
                <filter id="rbSoften" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="2.2" />
                </filter>
                <filter id="rbDrop" x="-30%" y="-30%" width="160%" height="160%">
                    <feDropShadow dx="-16" dy="10" stdDeviation="26" flood-color="#101211" flood-opacity="0.5" />
                </filter>
            </defs>

            <g filter="url(#rbDrop)">
                <path d="M330 -60 C 250 200, 620 360, 560 590 C 505 800, 300 900, 250 1060 L 980 1060 L 980 -60 Z" fill="url(#rbFold1)" filter="url(#rbSoften)" />
                <path d="M392 -60 C 312 200, 682 360, 622 590 C 567 800, 362 900, 312 1060 L 980 1060 L 980 -60 Z" fill="url(#rbFold2)" />
                <path d="M434 -60 C 354 200, 724 360, 664 590 C 609 800, 404 900, 354 1060 L 980 1060 L 980 -60 Z" fill="url(#rbFoldTan)" />
                <path d="M480 -60 C 400 200, 770 360, 710 590 C 655 800, 450 900, 400 1060 L 980 1060 L 980 -60 Z" fill="url(#rbFold3)" />
                <path d="M556 -60 C 476 200, 846 360, 786 590 C 731 800, 526 900, 476 1060 L 980 1060 L 980 -60 Z" fill="#0b0b0b" opacity="0.92" />
            </g>
        </svg>`;


    // The darker pages use a different backdrop: parallel waves that keep their
    // spacing all the way down, each fold a fifth wider than the one before it,
    // and the last one running off to the right so that side stays black.
    const WAVES = `
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
            <defs>
                <linearGradient id="wvFold1" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stop-color="#8a8a87" />
                    <stop offset="55%" stop-color="#606060" />
                    <stop offset="100%" stop-color="#474745" />
                </linearGradient>
                <linearGradient id="wvFold2" x1="0" y1="0" x2="0.8" y2="1">
                    <stop offset="0%" stop-color="#4a4a48" />
                    <stop offset="100%" stop-color="#2c2c2b" />
                </linearGradient>
                <linearGradient id="wvFoldTan" x1="0" y1="0" x2="0.4" y2="1">
                    <stop offset="0%" stop-color="#e6d2bc" />
                    <stop offset="45%" stop-color="#b09581" />
                    <stop offset="100%" stop-color="#7f6757" />
                </linearGradient>
                <linearGradient id="wvFold3" x1="0.2" y1="0" x2="1" y2="1">
                    <stop offset="0%" stop-color="#343432" />
                    <stop offset="100%" stop-color="#232322" />
                </linearGradient>
                <linearGradient id="wvFold4" x1="0.2" y1="0" x2="1" y2="1">
                    <stop offset="0%" stop-color="#1f1f1e" />
                    <stop offset="100%" stop-color="#151514" />
                </linearGradient>
                <linearGradient id="wvFold5" x1="0.2" y1="0" x2="1" y2="1">
                    <stop offset="0%" stop-color="#101010" />
                    <stop offset="100%" stop-color="#0a0a0a" />
                </linearGradient>
                <filter id="wvSoften" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="2" />
                </filter>
                <filter id="wvDrop" x="-30%" y="-30%" width="160%" height="160%">
                    <feDropShadow dx="-14" dy="10" stdDeviation="22" flood-color="#0d0d0d" flood-opacity="0.5" />
                </filter>
            </defs>

            <g filter="url(#wvDrop)">
                <path d="M 318 -20 C 373 90, 373 230, 318 340 C 263 450, 263 570, 318 680 C 373 790, 373 910, 318 1020 L 352 1020 C 407 910, 407 790, 352 680 C 297 570, 297 450, 352 340 C 407 230, 407 90, 352 -20 Z" fill="url(#wvFold1)" filter="url(#wvSoften)" />
                <path d="M 352 -20 C 407 90, 407 230, 352 340 C 297 450, 297 570, 352 680 C 407 790, 407 910, 352 1020 L 394 1020 C 449 910, 449 790, 394 680 C 339 570, 339 450, 394 340 C 449 230, 449 90, 394 -20 Z" fill="url(#wvFold2)" />
                <path d="M 394 -20 C 449 90, 449 230, 394 340 C 339 450, 339 570, 394 680 C 449 790, 449 910, 394 1020 L 446 1020 C 501 910, 501 790, 446 680 C 391 570, 391 450, 446 340 C 501 230, 501 90, 446 -20 Z" fill="url(#wvFoldTan)" />
                <path d="M 446 -20 C 501 90, 501 230, 446 340 C 391 450, 391 570, 446 680 C 501 790, 501 910, 446 1020 L 510 1020 C 565 910, 565 790, 510 680 C 455 570, 455 450, 510 340 C 565 230, 565 90, 510 -20 Z" fill="url(#wvFold3)" />
                <path d="M 510 -20 C 565 90, 565 230, 510 340 C 455 450, 455 570, 510 680 C 565 790, 565 910, 510 1020 L 588 1020 C 643 910, 643 790, 588 680 C 533 570, 533 450, 588 340 C 643 230, 643 90, 588 -20 Z" fill="url(#wvFold4)" />
                <path d="M 588 -20 C 643 90, 643 230, 588 340 C 533 450, 533 570, 588 680 C 643 790, 643 910, 588 1020 L 682 1020 C 737 910, 737 790, 682 680 C 627 570, 627 450, 682 340 C 737 230, 737 90, 682 -20 Z" fill="url(#wvFold5)" />
                <path d="M 682 -20 C 737 90, 737 230, 682 340 C 627 450, 627 570, 682 680 C 737 790, 737 910, 682 1020 L 2200 1020 L 2200 -20 Z" fill="#050505" />
            </g>
        </svg>`;

    // Softer folds: the original S-curves, narrowed and pushed right so they frame
    // the page instead of crossing it.
    const FOLDS = `
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
            <defs>
                <linearGradient id="fdA" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#8a8a87" /><stop offset="100%" stop-color="#474745" /></linearGradient>
                <linearGradient id="fdB" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#474745" /><stop offset="100%" stop-color="#1f1f1e" /></linearGradient>
                <linearGradient id="fdT" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0%" stop-color="#e6d2bc" /><stop offset="45%" stop-color="#b09581" /><stop offset="100%" stop-color="#7f6757" /></linearGradient>
                <linearGradient id="fdC" x1="0.2" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1f1f1e" /><stop offset="100%" stop-color="#101010" /></linearGradient>
                <filter id="fdSoft" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation="2" /></filter>
                <filter id="fdShade" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="-14" dy="10" stdDeviation="22" flood-color="#0d0d0d" flood-opacity="0.5" /></filter>
            </defs>

            <g filter="url(#fdShade)">
                <path d="M 620 -20 C 770 260, 580 500, 710 760 C 770 880, 680 960, 700 1020 L 780 1020 C 760 960, 850 880, 790 760 C 660 500, 850 260, 700 -20 Z" fill="url(#fdA)" filter="url(#fdSoft)" />
                <path d="M 700 -20 C 850 260, 660 500, 790 760 C 850 880, 760 960, 780 1020 L 850 1020 C 830 960, 920 880, 860 760 C 730 500, 920 260, 770 -20 Z" fill="url(#fdT)" />
                <path d="M 770 -20 C 920 260, 730 500, 860 760 C 920 880, 830 960, 850 1020 L 910 1020 C 890 960, 980 880, 920 760 C 790 500, 980 260, 830 -20 Z" fill="url(#fdC)" />
                <path d="M 830 -20 C 980 260, 790 500, 920 760 C 980 880, 890 960, 910 1020 L 2200 1020 L 2200 -20 Z" fill="#050505" />
            </g>
        </svg>`;

    // Diagonal sweep: the same folds turned on their side, running corner to corner.
    const DIAGONAL = `
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
            <defs>
                <linearGradient id="dgA" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#8a8a87" /><stop offset="100%" stop-color="#474745" /></linearGradient>
                <linearGradient id="dgB" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#474745" /><stop offset="100%" stop-color="#1f1f1e" /></linearGradient>
                <linearGradient id="dgT" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0%" stop-color="#e6d2bc" /><stop offset="45%" stop-color="#b09581" /><stop offset="100%" stop-color="#7f6757" /></linearGradient>
                <linearGradient id="dgC" x1="0.2" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1f1f1e" /><stop offset="100%" stop-color="#101010" /></linearGradient>
                <filter id="dgSoft" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation="2" /></filter>
                <filter id="dgShade" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="-14" dy="10" stdDeviation="22" flood-color="#0d0d0d" flood-opacity="0.5" /></filter>
            </defs>

            <g filter="url(#dgShade)" transform="rotate(-24 500 500)">
                <path d="M 340 -20 C 380 90, 380 230, 340 340 C 300 450, 300 570, 340 680 C 380 790, 380 910, 340 1020 L 420 1020 C 460 910, 460 790, 420 680 C 380 570, 380 450, 420 340 C 460 230, 460 90, 420 -20 Z" fill="url(#dgA)" filter="url(#dgSoft)" />
                <path d="M 420 -20 C 460 90, 460 230, 420 340 C 380 450, 380 570, 420 680 C 460 790, 460 910, 420 1020 L 480 1020 C 520 910, 520 790, 480 680 C 440 570, 440 450, 480 340 C 520 230, 520 90, 480 -20 Z" fill="url(#dgB)" />
                <path d="M 480 -20 C 520 90, 520 230, 480 340 C 440 450, 440 570, 480 680 C 520 790, 520 910, 480 1020 L 560 1020 C 600 910, 600 790, 560 680 C 520 570, 520 450, 560 340 C 600 230, 600 90, 560 -20 Z" fill="url(#dgT)" />
                <path d="M 560 -20 C 600 90, 600 230, 560 340 C 520 450, 520 570, 560 680 C 600 790, 600 910, 560 1020 L 660 1020 C 700 910, 700 790, 660 680 C 620 570, 620 450, 660 340 C 700 230, 700 90, 660 -20 Z" fill="url(#dgC)" />
                <path d="M 660 -20 C 700 90, 700 230, 660 340 C 620 450, 620 570, 660 680 C 700 790, 700 910, 660 1020 L 2600 1600 L 2600 -600 Z" fill="#050505" />
            </g>
        </svg>`;

    // Ripple rings: faint arcs spreading from the top right, echoing the page
    // transition. No hard edges anywhere.
    const RINGS = `
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
            <defs>
                <linearGradient id="rgA" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#8a8a87" /><stop offset="100%" stop-color="#474745" /></linearGradient>
                <linearGradient id="rgB" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#474745" /><stop offset="100%" stop-color="#1f1f1e" /></linearGradient>
                <linearGradient id="rgT" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0%" stop-color="#e6d2bc" /><stop offset="45%" stop-color="#b09581" /><stop offset="100%" stop-color="#7f6757" /></linearGradient>
                <linearGradient id="rgC" x1="0.2" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1f1f1e" /><stop offset="100%" stop-color="#101010" /></linearGradient>
                <filter id="rgSoft" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation="2" /></filter>
                <filter id="rgShade" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="-14" dy="10" stdDeviation="22" flood-color="#0d0d0d" flood-opacity="0.5" /></filter>
            </defs>

            <g>
                <circle cx="940" cy="90" r="225" fill="none" stroke="rgba(246, 245, 248, 0.075)" stroke-width="2" />
                <circle cx="940" cy="90" r="330" fill="none" stroke="rgba(246, 245, 248, 0.075)" stroke-width="2" />
                <circle cx="940" cy="90" r="435" fill="none" stroke="rgba(246, 245, 248, 0.075)" stroke-width="2" />
                <circle cx="940" cy="90" r="540" fill="none" stroke="rgba(203, 180, 159, 0.5)" stroke-width="5" />
                <circle cx="940" cy="90" r="645" fill="none" stroke="rgba(246, 245, 248, 0.075)" stroke-width="2" />
                <circle cx="940" cy="90" r="750" fill="none" stroke="rgba(246, 245, 248, 0.075)" stroke-width="2" />
                <circle cx="940" cy="90" r="855" fill="none" stroke="rgba(203, 180, 159, 0.5)" stroke-width="5" />
                <circle cx="940" cy="90" r="960" fill="none" stroke="rgba(246, 245, 248, 0.075)" stroke-width="2" />
                <circle cx="940" cy="90" r="1065" fill="none" stroke="rgba(246, 245, 248, 0.075)" stroke-width="2" />
            </g>
        </svg>`;

    // Creased paper: straight-edged facets instead of curves, like a folded sheet
    // catching the light.
    const CREASED = `
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
            <defs>
                <linearGradient id="crA" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#8a8a87" /><stop offset="100%" stop-color="#474745" /></linearGradient>
                <linearGradient id="crB" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#474745" /><stop offset="100%" stop-color="#1f1f1e" /></linearGradient>
                <linearGradient id="crT" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0%" stop-color="#e6d2bc" /><stop offset="45%" stop-color="#b09581" /><stop offset="100%" stop-color="#7f6757" /></linearGradient>
                <linearGradient id="crC" x1="0.2" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1f1f1e" /><stop offset="100%" stop-color="#101010" /></linearGradient>
                <filter id="crSoft" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation="2" /></filter>
                <filter id="crShade" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="-14" dy="10" stdDeviation="22" flood-color="#0d0d0d" flood-opacity="0.5" /></filter>
            </defs>

            <g filter="url(#crShade)">
                <path d="M 520 -20 L 690 -20 L 430 1020 L 300 1020 Z" fill="url(#crA)" />
                <path d="M 690 -20 L 810 -20 L 545 1020 L 430 1020 Z" fill="url(#crT)" />
                <path d="M 810 -20 L 900 -20 L 640 1020 L 545 1020 Z" fill="url(#crC)" />
                <path d="M 900 -20 L 2200 -20 L 2200 1020 L 640 1020 Z" fill="#050505" />
            </g>
        </svg>`;

    // Chevron: the folds bent into a V pointing right, so the artwork has a
    // direction rather than just a drift.
    const CHEVRON = `
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
            <defs>
                <linearGradient id="cvA" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#8a8a87" /><stop offset="100%" stop-color="#474745" /></linearGradient>
                <linearGradient id="cvB" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#474745" /><stop offset="100%" stop-color="#1f1f1e" /></linearGradient>
                <linearGradient id="cvT" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0%" stop-color="#e6d2bc" /><stop offset="45%" stop-color="#b09581" /><stop offset="100%" stop-color="#7f6757" /></linearGradient>
                <linearGradient id="cvC" x1="0.2" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1f1f1e" /><stop offset="100%" stop-color="#101010" /></linearGradient>
                <filter id="cvSoft" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation="2" /></filter>
                <filter id="cvShade" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="-14" dy="10" stdDeviation="22" flood-color="#0d0d0d" flood-opacity="0.5" /></filter>
            </defs>

            <g filter="url(#cvShade)">
                <path d="M 180 -20 L 390 500 L 180 1020 L 270 1020 L 480 500 L 270 -20 Z" fill="url(#cvA)" filter="url(#cvSoft)" />
                <path d="M 270 -20 L 480 500 L 270 1020 L 345 1020 L 555 500 L 345 -20 Z" fill="url(#cvB)" />
                <path d="M 345 -20 L 555 500 L 345 1020 L 415 1020 L 625 500 L 415 -20 Z" fill="url(#cvT)" />
                <path d="M 415 -20 L 625 500 L 415 1020 L 500 1020 L 710 500 L 500 -20 Z" fill="url(#cvC)" />
                <path d="M 500 -20 L 710 500 L 500 1020 L 2200 1020 L 2200 -20 Z" fill="#050505" />
            </g>
        </svg>`;

    // Grid: a faint engineering grid with one tan line running through it.
    const GRID = `
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
            <defs>
                <linearGradient id="grA" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#8a8a87" /><stop offset="100%" stop-color="#474745" /></linearGradient>
                <linearGradient id="grB" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#474745" /><stop offset="100%" stop-color="#1f1f1e" /></linearGradient>
                <linearGradient id="grT" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0%" stop-color="#e6d2bc" /><stop offset="45%" stop-color="#b09581" /><stop offset="100%" stop-color="#7f6757" /></linearGradient>
                <linearGradient id="grC" x1="0.2" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1f1f1e" /><stop offset="100%" stop-color="#101010" /></linearGradient>
                <filter id="grSoft" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation="2" /></filter>
                <filter id="grShade" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="-14" dy="10" stdDeviation="22" flood-color="#0d0d0d" flood-opacity="0.5" /></filter>
            </defs>

            <g>
                <rect x="820" y="-20" width="1400" height="1060" fill="#050505" />
                <line x1="0" y1="-20" x2="0" y2="1020" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="-20" y1="0" x2="1020" y2="0" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="64" y1="-20" x2="64" y2="1020" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="-20" y1="64" x2="1020" y2="64" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="128" y1="-20" x2="128" y2="1020" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="-20" y1="128" x2="1020" y2="128" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="192" y1="-20" x2="192" y2="1020" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="-20" y1="192" x2="1020" y2="192" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="256" y1="-20" x2="256" y2="1020" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="-20" y1="256" x2="1020" y2="256" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="320" y1="-20" x2="320" y2="1020" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="-20" y1="320" x2="1020" y2="320" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="384" y1="-20" x2="384" y2="1020" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="-20" y1="384" x2="1020" y2="384" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="448" y1="-20" x2="448" y2="1020" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="-20" y1="448" x2="1020" y2="448" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="512" y1="-20" x2="512" y2="1020" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="-20" y1="512" x2="1020" y2="512" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="576" y1="-20" x2="576" y2="1020" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="-20" y1="576" x2="1020" y2="576" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="640" y1="-20" x2="640" y2="1020" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="-20" y1="640" x2="1020" y2="640" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="704" y1="-20" x2="704" y2="1020" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="-20" y1="704" x2="1020" y2="704" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="768" y1="-20" x2="768" y2="1020" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="-20" y1="768" x2="1020" y2="768" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="832" y1="-20" x2="832" y2="1020" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="-20" y1="832" x2="1020" y2="832" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="896" y1="-20" x2="896" y2="1020" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="-20" y1="896" x2="1020" y2="896" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="960" y1="-20" x2="960" y2="1020" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="-20" y1="960" x2="1020" y2="960" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="1024" y1="-20" x2="1024" y2="1020" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="-20" y1="1024" x2="1020" y2="1024" stroke="rgba(246, 245, 248, 0.06)" stroke-width="1.5" />
                <line x1="640" y1="-20" x2="640" y2="1020" stroke="rgba(203, 180, 159, 0.7)" stroke-width="4" />
                <rect x="640" y="256" width="64" height="64" fill="rgba(203, 180, 159, 0.22)" />
            </g>
        </svg>`;

    function addRibbons() {
        if (document.querySelector('.ribbons')) return;
        const holder = document.createElement('div');
        holder.className = 'ribbons';
        holder.setAttribute('aria-hidden', 'true');
        const variants = { wave: WAVES, folds: FOLDS, diagonal: DIAGONAL, rings: RINGS, creased: CREASED, chevron: CHEVRON, grid: GRID };
        holder.innerHTML = variants[document.body.dataset.ribbons] || RIBBONS;
        // A page whose artwork spans the whole document rather than the viewport
        // stretches it to fit, instead of scaling up to cover and cropping.
        if (document.body.dataset.ribbonsFit === 'stretch') {
            const art = holder.querySelector('svg');
            if (art) art.setAttribute('preserveAspectRatio', 'none');
        }
        document.body.insertBefore(holder, document.body.firstChild);

        if (document.body.dataset.ribbonsDrift) startDrift(holder);
    }

    // A backdrop pinned to the viewport doesn't move at all, which can feel
    // stuck on a long page. This lets it slide a little as you scroll: the
    // whole travel is DRIFT_PX from the top of the page to the bottom. The
    // element is taller than the viewport (see the CSS) so the slide never
    // opens a gap underneath it.
    function startDrift(holder) {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

        const drift = Number(document.body.dataset.ribbonsDrift) || 0;
        if (!drift) return;

        let pending = false;

        function place() {
            pending = false;
            const range = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
            const travelled = Math.min(window.scrollY / range, 1) * drift;
            holder.style.transform = 'translate3d(0, ' + -travelled.toFixed(1) + 'px, 0)';
        }

        function onScroll() {
            if (pending) return;
            pending = true;
            requestAnimationFrame(place);
        }

        place();
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onScroll, { passive: true });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', addRibbons);
    } else {
        addRibbons();
    }
})();
