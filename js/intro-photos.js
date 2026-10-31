// The sign-up intro's photos (the violet look, intro-violet.js), and their
// credits (credits.js shows them on the credits page). Every address is in
// this one list, so they can be swapped for copies on our own server here and
// nowhere else. Unsplash and Pexels photos, used under their licences; credit
// is not required, and is given anyway. None shows a face as its subject,
// a body result, a scale or a brand.
//
// window.BroteinIntroPhotos:
//   list            [{ key, url, subject, by, source, licence, licenceUrl, page }]
//   url(key, w)     the photo's address at about w pixels wide ('' for none)
(function () {
    const UNSPLASH = { source: 'Unsplash', licence: 'Unsplash License', licenceUrl: 'https://unsplash.com/license' };
    const PEXELS = { source: 'Pexels', licence: 'Pexels License', licenceUrl: 'https://www.pexels.com/license/' };

    // url is the photo at 900 wide; url() asks the service for another width.
    const PHOTOS = [
        { key: 'chalk', url: 'https://images.unsplash.com/photo-1644085159448-1659fd88a217?w=900&q=70&auto=format', subject: 'Chalked hand gripping a kettlebell on black', by: 'Jan Gunnar Nygård', page: 'https://unsplash.com/photos/a-man-is-holding-a-kettle-in-the-air-10FlDY7YBWo', ...UNSPLASH },
        { key: 'sunset', url: 'https://images.unsplash.com/photo-1594882645126-14020914d58d?w=900&q=70&auto=format', subject: 'Runner silhouette on a rocky trail at sunset', by: 'Venti Views', page: 'https://unsplash.com/photos/woman-running-on-rocky-trail-I1EWTM5mFEM', ...UNSPLASH },
        { key: 'redDumbbell', url: 'https://images.pexels.com/photos/7690454/pexels-photo-7690454.jpeg?w=900&auto=compress', subject: 'Single dumbbell on a red-lit gym floor', by: 'cottonbro studio', page: 'https://www.pexels.com/photo/a-dumbbell-on-the-floor-7690454/', ...PEXELS },
        { key: 'tealRack', url: 'https://images.unsplash.com/photo-1734630341082-0fec0e10126c?w=900&q=70&auto=format', subject: 'Dumbbell rack close-up in teal tones', by: 'Jason Grant', page: 'https://unsplash.com/photos/a-row-of-dumbs-in-a-gym-m4Jqyv5VwqY', ...UNSPLASH },
        { key: 'chalkClap', url: 'https://images.unsplash.com/photo-1544955752-78051eb9b0b8?w=900&q=70&auto=format', subject: 'Chalked hands clapping, chalk dust against black', by: 'Herbert Goetsch', page: 'https://unsplash.com/photos/time-lapse-photography-of-persons-hand-with-powder-jybQOCm2jXo', ...UNSPLASH },
        { key: 'bottles', url: 'https://images.pexels.com/photos/7690201/pexels-photo-7690201.jpeg?w=900&auto=compress', subject: 'Two sports water bottles on a dark gym floor', by: 'cottonbro studio', page: 'https://www.pexels.com/photo/sports-bottles-on-the-floor-7690201/', ...PEXELS },
        { key: 'gymFloor', url: 'https://images.unsplash.com/photo-1637430308606-86576d8fef3c?w=900&q=70&auto=format', subject: 'Dim gym with warm light and rows of machines', by: 'Mohamed Fareed', page: 'https://unsplash.com/photos/a-gym-with-a-row-of-exercise-machines-rbSNsoXk-3A', ...UNSPLASH },
        { key: 'cable', url: 'https://images.pexels.com/photos/35529263/pexels-photo-35529263.jpeg?w=900&auto=compress', subject: 'Rope attachment on a cable pulley in cool blue light', by: 'Arun kachhwaha', page: 'https://www.pexels.com/photo/gym-equipment-with-rope-pulley-in-fitness-center-35529263/', ...PEXELS },
        { key: 'trailLeap', url: 'https://images.unsplash.com/photo-1718248028293-934f04a578db?w=900&q=70&auto=format', subject: 'Trail runner mid-leap against a blue sky', by: 'Venti Views', page: 'https://unsplash.com/photos/man-leaping-while-trail-running--UYedjT31zY', ...UNSPLASH },
        { key: 'stretch', url: 'https://images.pexels.com/photos/4164767/pexels-photo-4164767.jpeg?w=900&auto=compress', subject: 'Hamstring stretch on a gym floor', by: 'Ivan S', page: 'https://www.pexels.com/photo/person-stretching-at-a-gym-4164767/', ...PEXELS },
        { key: 'motion', url: 'https://images.unsplash.com/photo-1766970096320-c62c49517226?w=900&q=70&auto=format', subject: 'Runner in motion blur on a street, legs only', by: 'Felix yu', page: 'https://unsplash.com/photos/runner-in-motion-on-a-street-ZlwCocz11D8', ...UNSPLASH },
        { key: 'ironPlate', url: 'https://images.unsplash.com/photo-1767404890859-73752f06716c?w=900&q=70&auto=format', subject: 'Close-up of a 45 lb iron plate', by: 'Russell Moore', page: 'https://unsplash.com/photos/close-up-of-a-45-lbs-weight-plate-Dfk3z6fDN84', ...UNSPLASH },
        { key: 'deadlift', url: 'https://images.unsplash.com/photo-1521804906057-1df8fdb718b7?w=900&q=70&auto=format', subject: 'Deadlift set-up from the side, hands and legs only', by: 'Victor Freitas', page: 'https://unsplash.com/photos/person-lifting-barbell-in-gym-vqDAUejnwKw', ...UNSPLASH },
        { key: 'weightStack', url: 'https://images.unsplash.com/photo-1790094181064-9782262bab25?w=900&q=70&auto=format', subject: 'Chain and weight stack on a red cable machine', by: 'Stefan Vibes', page: 'https://unsplash.com/photos/weight-stack-chain-on-gym-machine-C7ko7Oi1XqA', ...UNSPLASH },
        { key: 'lightRunner', url: 'https://images.pexels.com/photos/15875672/pexels-photo-15875672.jpeg?w=900&auto=compress', subject: 'Runner silhouette crossing a strip of light in the dark', by: 'Caique Araujo', page: 'https://www.pexels.com/photo/runner-on-the-track-in-shade-15875672/', ...PEXELS },
        { key: 'floorPlate', url: 'https://images.unsplash.com/photo-1766287453186-4d47a231376e?w=900&q=70&auto=format', subject: 'Barbell plate on a dark gym floor, low angle', by: 'Rodrigo Rodrigues | WOLF Λ R T', page: 'https://unsplash.com/photos/a-close-up-of-a-barbell-weight-on-a-gym-floor-feR_xwPVfmI', ...UNSPLASH },
        { key: 'mountainRoad', url: 'https://images.unsplash.com/photo-1522040942177-269680274214?w=900&q=70&auto=format', subject: 'Runner from behind on a mountain road at dusk', by: 'Sage Friedman', page: 'https://unsplash.com/photos/woman-jogging-on-gray-road-across-mountain-during-daytime-TT2J5t1QaMw', ...UNSPLASH },
        { key: 'emptyGym', url: 'https://images.pexels.com/photos/1552252/pexels-photo-1552252.jpeg?w=900&auto=compress', subject: 'Lone barbell in a dim, empty gym', by: 'Leon Mart', page: 'https://www.pexels.com/photo/barbell-on-the-floor-1552252/', ...PEXELS },
        { key: 'runners', url: 'https://images.unsplash.com/photo-1552674605-db6ffd4facb5?w=900&q=70&auto=format', subject: 'Three runners in silhouette on a road against a bright sky', by: 'Fitsum Admasu', page: 'https://unsplash.com/photos/silhouette-of-three-women-running-on-grey-concrete-road-oGv9xIl7DkY', ...UNSPLASH },
        { key: 'stripLights', url: 'https://images.unsplash.com/photo-1778828494354-9b717d36dc99?w=900&q=70&auto=format', subject: 'Dark gym interior with cool strip lights', by: 'Salman Sidheek', page: 'https://unsplash.com/photos/dark-gym-interior-with-exercise-equipment-and-weight-machines-iW79tgCbiMs', ...UNSPLASH },
        { key: 'heavyRack', url: 'https://images.pexels.com/photos/14289784/pexels-photo-14289784.jpeg?w=900&auto=compress', subject: 'Heavy dumbbells on a rack in low light', by: "Nica's Photo", page: 'https://www.pexels.com/photo/dumbbells-on-a-rack-14289784/', ...PEXELS },
        { key: 'neonGym', url: 'https://images.pexels.com/photos/29392546/pexels-photo-29392546.jpeg?w=900&auto=compress', subject: 'Mirrored gym with teal neon light, no people', by: 'foad shariyati', page: 'https://www.pexels.com/photo/dimly-lit-modern-gym-with-equipment-reflection-29392546/', ...PEXELS },
        { key: 'tunnel', url: 'https://images.pexels.com/photos/37019017/pexels-photo-37019017.jpeg?w=900&auto=compress', subject: 'Two runners silhouetted in a tunnel', by: 'Piotr Śliwiński', page: 'https://www.pexels.com/photo/silhouette-of-joggers-in-an-urban-tunnel-37019017/', ...PEXELS },
        { key: 'plateLock', url: 'https://images.unsplash.com/photo-1516481265257-97e5f4bc50d5?w=900&q=70&auto=format', subject: 'Lifter locking plates onto a barbell, hands and legs only', by: 'Victor Freitas', page: 'https://unsplash.com/photos/person-locking-gym-plates-on-barbell-KIzBvHNe7hY', ...UNSPLASH },
        { key: 'gymCorner', url: 'https://images.pexels.com/photos/4753890/pexels-photo-4753890.jpeg?w=900&auto=compress', subject: 'Dark gym corner with weights and window light', by: 'cottonbro studio', page: 'https://www.pexels.com/photo/black-and-white-wooden-table-4753890/', ...PEXELS },
        { key: 'salmon', url: 'https://images.unsplash.com/photo-1771384552858-feb0574f958d?w=900&q=70&auto=format', subject: 'Glazed salmon with rice in a dark pan', by: 'Jonathan Majam', page: 'https://unsplash.com/photos/a-delicious-meal-of-grilled-salmon-with-rice-and-vegetables-fahnPDK0GQA', ...UNSPLASH },
        { key: 'mealPrep', url: 'https://images.pexels.com/photos/4929677/pexels-photo-4929677.jpeg?w=900&auto=compress', subject: 'Meal prep boxes with salmon, asparagus, shrimp and sweet potato', by: 'Justin Doherty', page: 'https://www.pexels.com/photo/top-view-of-dishes-on-table-4929677/', ...PEXELS },
        { key: 'chickenPeas', url: 'https://images.unsplash.com/photo-1670398564097-0762e1b30b3a?w=900&q=70&auto=format', subject: 'Grilled chicken breast with peas on a dark plate', by: 'Elena Leya', page: 'https://unsplash.com/photos/chicken-breast-dinner-with-peas-DBVIb_rWUKw', ...UNSPLASH }
    ];

    const byKey = {};
    PHOTOS.forEach((photo) => { byKey[photo.key] = photo; });

    // Both services resize from the w= in the address.
    function url(key, width) {
        const photo = byKey[key];
        if (!photo) return '';
        return width ? photo.url.replace(/([?&])w=\d+/, `$1w=${Math.round(width)}`) : photo.url;
    }

    window.BroteinIntroPhotos = Object.freeze({ list: PHOTOS, url });
})();
