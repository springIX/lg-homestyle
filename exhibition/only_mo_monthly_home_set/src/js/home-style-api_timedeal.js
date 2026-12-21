(() => {
  class HomeStyleProductApi {
    constructor() {
      this.baseUrl = 'https://livingapi.lge.co.kr';
      this.packageBaseUrl = 'https://livingapi-alpha.lge.co.kr';

      this.imageBaseUrl = 'https://static-store.lge.co.kr';

      this.endpoints = {
        goods: '/itemsvc/ajax/v2/goods',
        packages: '/itemsvc/ajax/v1/packages',
        timeDeals: '/displaysvc/ajax/v1/time-deal/goods'
      };
    }

    async #request(url, options = {}) {
      try {
        const response = await fetch(url, options);
        if (!response.ok) throw new Error(`HTTP Error: ${response.status}`);
        return await response.json();
      } catch (error) {
        console.error(`[HomeStyleProductApi.request] 통신 오류: ${error.message}`);
        return null;
      }
    }

    async fetchProducts(goodsNos) {
      if (!goodsNos || !Array.isArray(goodsNos) || goodsNos.length === 0) {
        console.log('[HomeStyleProductApi.fetchProducts] 상품 번호 목록이 유효하지 않음');
        return null;
      }

      const url = `${this.baseUrl}${this.endpoints.goods}`;
      const response = await this.#request(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ goodsNos })
      });

      return response && response.data ? response.data : null;
    }

    async fetchPackages(goodsNos) {
      if (!goodsNos || !Array.isArray(goodsNos) || goodsNos.length === 0) {
        console.log('[HomeStyleProductApi.fetchPackages] 패키지 번호 목록이 유효하지 않음');
        return null;
      }

      const url = `${this.packageBaseUrl}${this.endpoints.packages}`;

      const response = await this.#request(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          goodsNos,
          exhibitYn: "Y"
        })
      });

      console.log(
        response?.data?.map(item => ({
          goodsNo: item.goodsNo,
          status: item.status,
          soldOutYn: item.soldOutYn
        }))
      );

      return response && response.data ? response.data : null;
    }

    async fetchTimeDeals() {
      const url = `${this.baseUrl}${this.endpoints.timeDeals}`;
      const response = await this.#request(url);

      if (!response) return null;
      return response?.data?.products || [];
    }
  }

  class HomeStyleProductUIController {
    static SELECTORS = {
      PRODUCT_WRAPPER: '.c-product--home-style',
      PRODUCT_ITEM: '.c-product--home-style .c-product__item',
      MAIN_SPAN: 'span[data-home-style-product]',
      MAIN_LINK: 'span[data-home-style-product] > a',
      IMAGE_WRAPPER: '.c-product__image-wrapper',
      PRODUCT_BRAND_NAME: '.c-product__brand-name',
      PRODUCT_NAME: '.c-product__name',
      PRICE_AREA: '.c-product__price-area',
      BADGE_CONTAINER: '.c-product__badge-container',
      SOLD_OUT_TEXT: '.c-product__sold-out-hidden-txt',
      IMAGE_VISUAL: '.c-product__visual',
      INFO_LINK: '.c-product__info-container .inner > a',
    };

    static CLASSES = {
      LOADING: 'c-product__item--loading',
      ERROR: 'c-product__item--error',
      SOLD_OUT: 'c-product__item--sold-out',
    };

    #useMockData = false; /*G25070000656, G25070005743, G25070001706*/
    #productDataMap = new Map();
    #timeDealDataMap = new Map();
    #timerInterval = null;
    #timeDealRefreshTimer = null;
    #hasLoadedOnce = false;

    constructor() {
      this.apiService = new HomeStyleProductApi();

      const isLocal = ['localhost', '127.0.0.1', ''].includes(window.location.hostname);
      if (isLocal && !this.#useMockData) {
        console.warn('[HomeStyleProductUIController] 로컬 환경에서는 홈스타일 API를 호출하지 않습니다. 목업 데이터를 사용하려면 #useMockData를 true로 설정하세요.');
        return;
      }

      this.#init();
    }

    async #init() {
      await this.#updateProducts();
    }

    async #updateProducts() {
      // 타임딜 목록을 먼저 받아 #timesale 상품 DOM을 자동 생성한다.
      const timeDeals = this.#useMockData
        ? []
        : await this.apiService.fetchTimeDeals();

      if (!this.#useMockData && Array.isArray(timeDeals)) {
        this.#buildTimeDealItems(timeDeals);
      }

      const elProductList = document.querySelector(
        HomeStyleProductUIController.SELECTORS.PRODUCT_WRAPPER
      );
      if (!elProductList) return;

      const elItems = document.querySelectorAll(HomeStyleProductUIController.SELECTORS.PRODUCT_ITEM);
      const productIds = [...document.querySelectorAll(HomeStyleProductUIController.SELECTORS.MAIN_SPAN)]
        .map(el => el.dataset.homeStyleProduct)
        .filter((id, index, self) => id && self.indexOf(id) === index);

      if (productIds.length === 0) {
        console.log('[HomeStyleProductUIController.updateProducts] 업데이트할 상품 ID가 없습니다.');
        this.#updateTimeSaleSwiper();
        this.#scheduleTimeDealRefresh(timeDeals || []);
        return;
      }

      if (!this.#hasLoadedOnce) {
        elItems.forEach(elItem => this.#setLoadingState(elItem, true));
      }

      let productList = []; // ✅ 여기로 이동

      try {
        if (this.#useMockData) {
          productList = await this.#getMockData(productIds);
        } else {
          const normalProductIds = productIds.filter(id => id.startsWith('G'));
          const packageProductIds = productIds.filter(id => id.startsWith('P'));

          const [normalProducts, packageProducts] = await Promise.all([
            normalProductIds.length
              ? this.apiService.fetchProducts(normalProductIds)
              : [],

            packageProductIds.length
              ? this.apiService.fetchPackages(packageProductIds)
              : []
          ]);

          (timeDeals || []).forEach((item) => {
            if (normalProductIds.includes(item.productId)) {
              this.#timeDealDataMap.set(item.productId, item);
            }
          });

          productList = [
            ...(normalProducts || []),
            ...(packageProducts || [])
          ];
        }

        console.log('[raw productList]', productList);
        console.log(
          '[goodsNos in productList]',
          (productList || []).map(item => item.goodsNo)
        );
        console.log(
          '[target product]',
          (productList || []).find(item => String(item.goodsNo) === 'G26010032123')
        );

        if (productList && productList.length > 0) {
          productList.forEach(item => this.#productDataMap.set(item.goodsNo, item));
          this.#renderProducts(elItems);
          this.#startTimers();
          this.#updateTimeSaleSwiper();
          this.#scheduleTimeDealRefresh(timeDeals || []);
          this.#hasLoadedOnce = true;

          setTimeout(() => {
            $(window).trigger('scroll');
          }, 0);
        } else {
          throw new Error('No valid product data returned');
        }
      } catch (error) {
        console.error('제품 정보를 가져오는 데 실패했습니다:', error);
        console.error('[debug productList]', productList);
        elItems.forEach(elItem => this.#renderErrorState(elItem));
        this.#scheduleTimeDealRefresh(timeDeals || []);
      }
    }

    #buildTimeDealItems(timeDeals) {
      const wrapper = document.querySelector(
        '#timesale .timesale_list > .swiper-wrapper'
      );
      if (!wrapper) return;

      const now = Date.now();
      const seen = new Set();

      const activeDeals = timeDeals.filter((item) => {
        const productId = String(item?.productId || '');
        const startDate = this.#parseApiDate(item?.startDate);
        const endDate = this.#parseApiDate(item?.endDate);

        if (!productId || seen.has(productId) || !startDate || !endDate) {
          return false;
        }

        const isActive =
          startDate.getTime() <= now &&
          now < endDate.getTime();

        if (isActive) seen.add(productId);
        return isActive;
      });

      this.#timeDealDataMap.clear();
      activeDeals.forEach((item) => {
        this.#timeDealDataMap.set(item.productId, item);
      });

      const currentIds = [...wrapper.querySelectorAll('[data-home-style-product]')]
        .map(element => element.dataset.homeStyleProduct);
      const nextIds = activeDeals.map(item => item.productId);
      const hasSameProducts =
        currentIds.length === nextIds.length &&
        currentIds.every((id, index) => id === nextIds[index]);

      const timer = document.querySelector('#timesale .timesale_timer');
      if (timer && activeDeals.length === 0) {
        timer.hidden = true;
        timer.removeAttribute('data-end-date');
        timer.removeAttribute('data-role');
      }

      this.#updateTimeSalePeriod(activeDeals);
      if (hasSameProducts) return;

      const slides = [];

      for (let index = 0; index < activeDeals.length; index += 2) {
        const pair = activeDeals.slice(index, index + 2);
        const itemsHTML = pair.map((item, pairIndex) => {
          const isFirstItem = index === 0 && pairIndex === 0;
          const itemClass = isFirstItem ? ' time_deal' : '';
          const timerAttribute = isFirstItem
            ? ' data-timer="timesale_timer"'
            : '';

          return `
            <li class="c-product__item homestyle_item${itemClass}"${timerAttribute}>
              <span data-home-style-product="${item.productId}"></span>
            </li>
          `;
        }).join('');

        slides.push(`
          <div class="swiper-slide c-product c-product--home-style">
            <ul class="c-product__list">
              ${itemsHTML}
            </ul>
          </div>
        `);
      }

      wrapper.innerHTML = slides.join('');
    }

    #updateTimeSalePeriod(activeDeals) {
      const period = document.querySelector('#timesale .home_set_tit p');
      if (!period) return;
      if (activeDeals.length === 0) {
        period.textContent = '현재 진행 중인 타임딜이 없습니다.';
        return;
      }

      const starts = activeDeals
        .map(item => this.#parseApiDate(item.startDate))
        .filter(Boolean);
      const ends = activeDeals
        .map(item => this.#parseApiDate(item.endDate))
        .filter(Boolean);

      if (!starts.length || !ends.length) return;

      const start = new Date(Math.min(...starts.map(date => date.getTime())));
      // API의 09:59:59 종료는 사용자에게 10시로 표시한다.
      const end = new Date(Math.max(...ends.map(date => date.getTime())) + 1000);
      const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
      const format = date =>
        `${date.getMonth() + 1}.${date.getDate()}(${weekdays[date.getDay()]}) ${date.getHours()}시`;

      period.textContent = `${format(start)} ~ ${format(end)}`;
    }

    #updateTimeSaleSwiper() {
      const swiperEl = document.querySelector('#timesale .timesale_list');
      const swiper = swiperEl?.swiper;
      if (!swiper) return;

      swiper.update();
      swiper.slideTo(0, 0);
      swiper.scrollbar?.updateSize();
    }

    #scheduleTimeDealRefresh(timeDeals) {
      if (this.#timeDealRefreshTimer) {
        clearTimeout(this.#timeDealRefreshTimer);
      }

      const now = Date.now();
      const changeTimes = timeDeals
        .flatMap(item => [
          this.#parseApiDate(item.startDate)?.getTime(),
          this.#parseApiDate(item.endDate)?.getTime()
        ])
        .filter(time => time && time > now)
        .sort((a, b) => a - b);

      const nextBoundaryDelay = changeTimes.length
        ? changeTimes[0] - now + 1500
        : Infinity;

      // API 편성 변경도 반영하도록 최대 5분마다 다시 확인한다.
      const delay = Math.min(nextBoundaryDelay, 5 * 60 * 1000);

      this.#timeDealRefreshTimer = setTimeout(() => {
        this.#updateProducts();
      }, delay);
    }

    #renderProducts(elItems) {
      elItems.forEach((elItem) => {
        const elMainSpan = elItem.querySelector(HomeStyleProductUIController.SELECTORS.MAIN_SPAN);
        if (!elMainSpan) return;

        const productId = elMainSpan.dataset.homeStyleProduct;
        const productData = this.#productDataMap.get(productId);

        if (!productData) {
          this.#renderErrorState(elItem);
          return;
        }

        this.#setLoadingState(elItem, false);
        this.#updateProductCard(elItem, productData);
      });
    }

    #updateProductCard(elItem, data) {
      const elements = this.#getCardElements(elItem);
      if (!elements.mainSpan) return;
      const packageDetail = elements.mainSpan.dataset.detail || '';

      const isCardSoldOut = this.#isSoldOut(data);

      const isPackage = data.goodsNo?.startsWith('P');

      const detailUrl = isPackage
        ? `https://homestyle.lge.co.kr/package?packageId=${data.goodsNo}`
        : `https://homestyle.lge.co.kr/item?productId=${data.goodsNo}`;

      if (elements.mainLink) {
        elements.mainLink.href = detailUrl;
      }

      if (elements.infoLink) {
        elements.infoLink.href = detailUrl;
      }

      // 이미지
      if (elements.imageWrapper) {
        const imageUrl = data.imgPath || '';
        elements.imageWrapper.innerHTML = `
      <img src="${this.apiService.imageBaseUrl}${imageUrl}?aw=1&ah=1&rw=500&rh=500"
           alt="${data.imgAlt || ''}"
           class="c-product__image">
    `;
      }

      // 텍스트
      if (elements.brandName) elements.brandName.textContent = data.brandNm || '';
      if (elements.name) elements.name.textContent = data.goodsNm || '';

      /**
       * ✅ badge container는 "항상 유지"
       * - 없으면 생성
       * - 있으면 비우고(초기화), badgeHTML 있으면 채움
       */
      let container = elements.badgeContainer;
      if (!container) {
        container = document.createElement('div');
        container.className = 'c-product__badge-container';

        const inner = elItem.querySelector('.c-product__info-container .inner');
        if (inner) inner.appendChild(container);
        else elItem.querySelector('.c-product__info-container')?.appendChild(container);
      }

      // 품절/정상 상관없이 일단 비우기 (원복: empty container 유지)
      container.innerHTML = '';

      /** ============================
       *  품절 처리
       * ============================ */
      /** ============================
       *  가격 처리
       *  → 품절 여부와 상관없이 항상 노출
       * ============================ */
      if (elements.priceArea && data.price) {
        const timeDealData = this.#timeDealDataMap.get(data.goodsNo);

        const priceData = timeDealData
          ? {
            marketPrice: timeDealData.price?.originalPrice,
            // currentPrice는 상품/쿠폰 할인가이며,
            // 카드 할인까지 포함한 최대혜택가는 bestPrice이다.
            bestPrice: timeDealData.price?.bestPrice
          }
          : data.price;

        elements.priceArea.innerHTML = this.#createPriceHTML(priceData);
      }

      this.#renderTimeDealTimer(
        elItem,
        this.#timeDealDataMap.get(data.goodsNo)
      );

      if (isCardSoldOut) {
        // 품절일 때는 가격은 그대로 두고,
        // 필요하면 품절 배지만 추가
        container.insertAdjacentHTML('afterbegin', `<span class="c-product__badge c-product__badge--soldout">일시 품절</span>`);
      } else {
        /** ============================
         *  뱃지 생성
         * ============================ */
        const badgeHTML = `
      ${this.#createDiscountBadgeHTML(data)}
      ${this.#renderCardDiscountBadge(data)}
      `.trim();

        if (badgeHTML) {
          container.insertAdjacentHTML('afterbegin', badgeHTML);
        }
      }

      // 클래스/접근성 처리
      elItem.classList.toggle(HomeStyleProductUIController.CLASSES.SOLD_OUT, isCardSoldOut);
      this.#toggleSoldOutAccessibilityText(elItem, isCardSoldOut);
      this.#ensurePriceVisible(elItem);

      if (packageDetail) {
        const infoContainer = elItem.querySelector('.c-product__info-container .inner > a');
        let packageContents = elItem.querySelector('.package_contents');

        if (!packageContents) {
          packageContents = document.createElement('p');
          packageContents.className = 'package_contents';
          infoContainer.appendChild(packageContents); // 마지막에 추가
        }

        packageContents.textContent = packageDetail;
      }
    }

    #createDiscountBadgeHTML(data) {
      if (!data.price) return '';
      const { marketPrice, bestPrice } = data.price;
      if (!marketPrice || marketPrice <= 0) return '';
      if (!bestPrice || bestPrice <= 0) return '';
      const discountRate = Math.trunc(((marketPrice - bestPrice) / marketPrice) * 100);
      if (Number.isNaN(discountRate) || discountRate <= 0) return '';
      return `<span class="c-product__badge c-product__badge--sale discount_rate">${discountRate}</span>`;
    }

    #renderCardDiscountBadge(data) {
      if (data?.price?.cardDcRate && data.price.cardDcRate > 0) {
        return `<span class="c-product__badge c-product__badge--sale">최대 혜택가</span>`;
      }
      return '';
    }

    #getCardElements(elItem) {
      return {
        mainSpan: elItem.querySelector(HomeStyleProductUIController.SELECTORS.MAIN_SPAN),
        mainLink: elItem.querySelector(HomeStyleProductUIController.SELECTORS.MAIN_LINK),
        infoLink: elItem.querySelector(HomeStyleProductUIController.SELECTORS.INFO_LINK),
        imageWrapper: elItem.querySelector(HomeStyleProductUIController.SELECTORS.IMAGE_WRAPPER),
        brandName: elItem.querySelector(HomeStyleProductUIController.SELECTORS.PRODUCT_BRAND_NAME),
        name: elItem.querySelector(HomeStyleProductUIController.SELECTORS.PRODUCT_NAME),
        priceArea: elItem.querySelector(HomeStyleProductUIController.SELECTORS.PRICE_AREA),
        badgeContainer: elItem.querySelector(HomeStyleProductUIController.SELECTORS.BADGE_CONTAINER),
      };
    }

    #isSoldOut(data) {
      return (
        data.soldOutYn === 'Y' ||
        data.status === 'TEMPORARILY_OUT_OF_STOCK' ||
        data.status === 'ENDED'
      );
    }

    #toggleSoldOutAccessibilityText(element, isSoldOut) {
      const elSoldOutText = element.querySelector(HomeStyleProductUIController.SELECTORS.SOLD_OUT_TEXT);
      if (isSoldOut && !elSoldOutText) {
        const elSoldOut = document.createElement('div');
        elSoldOut.className = 'c-product__sold-out-hidden-txt';
        elSoldOut.innerHTML = '<span class="blind">해당 제품은 현재 일시 품절입니다.</span>';
        element.insertBefore(elSoldOut, element.firstChild);
      } else if (!isSoldOut && elSoldOutText) {
        elSoldOutText.remove();
      }
    }

    #ensurePriceVisible(elItem) {
      const priceArea = elItem.querySelector(HomeStyleProductUIController.SELECTORS.PRICE_AREA);
      if (!priceArea) return;

      const originalItem = priceArea.querySelector('.c-product__price-item--original');
      if (originalItem) return;

      const memberValueEl = priceArea.querySelector('.c-product__price-value--member');
      if (!memberValueEl) return;

      const memberText = (memberValueEl.textContent || '').trim();
      if (!memberText) return;

      priceArea.innerHTML = `
        <ul class="c-product__price-list c-product__price-list--one-time-purchase">
          <li class="c-product__price-item c-product__price-item--member">
            <span class="c-product__price-label c-product__price-label--member blind"></span>
            <span class="c-product__price-value c-product__price-value--member"><strong>${memberText}</strong><span class="c-product__unit"></span></span>
          </li>
        </ul>
      `;
    }

    #createPriceHTML(priceData) {
      const { bestPrice, marketPrice } = priceData;
      const format = (num) => new Intl.NumberFormat('ko-KR').format(num);

      if (!bestPrice) return '';

      if (bestPrice === marketPrice) {
        return `
          <ul class="c-product__price-list c-product__price-list--one-time-purchase">
            <li class="c-product__price-item c-product__price-item--member">
              <span class="c-product__price-label c-product__price-label--member blind"></span>
              <span class="c-product__price-value c-product__price-value--member"><strong>${format(bestPrice)}</strong><span class="c-product__unit"></span></span>
            </li>
          </ul>
        `;
      } else {
        return `
          <ul class="c-product__price-list c-product__price-list--one-time-purchase">
            <li class="c-product__price-item c-product__price-item--original">
              <span class="c-product__price-label c-product__price-label--original blind"></span>
              <span class="c-product__price-value c-product__price-value--original"><del>${format(marketPrice)}</del></span>
            </li>
            <li class="c-product__price-item c-product__price-item--member">
              <span class="c-product__price-label c-product__price-label--member blind"></span>
              <span class="c-product__price-value c-product__price-value--member"><strong>${format(bestPrice)}</strong><span class="c-product__unit"></span></span>
            </li>
          </ul>
        `;
      }
    }

    #renderTimeDealTimer(elItem, timeDealData) {
      const isTimeDeal = elItem.classList.contains('time_deal');
      const targetClass = (elItem.dataset.timer || '')
        .trim()
        .replace(/^\./, '');

      let timer = targetClass
        ? document.querySelector(`.${CSS.escape(targetClass)}`)
        : elItem.querySelector('[data-role="time-deal-timer"]');

      // time_deal 클래스가 없거나 종료일이 없으면 타이머 숨김
      if (!isTimeDeal || !timeDealData?.endDate) {
        if (timer && targetClass) {
          timer.hidden = true;
          timer.removeAttribute('data-end-date');
          timer.removeAttribute('data-role');
        } else {
          timer?.remove();
        }

        return;
      }

      // data-timer로 지정한 외부 박스를 찾지 못한 경우
      if (targetClass && !timer) {
        console.warn(
          `[TimeDeal] .${targetClass} 타이머 박스를 찾을 수 없습니다.`
        );

        return;
      }

      // data-timer가 없으면 상품 내부에 기본 타이머 생성
      if (!timer) {
        const info = elItem.querySelector(
          '.c-product__info-container .inner'
        );

        if (!info) return;

        timer = document.createElement('div');
        timer.className = 'c-product__time-deal-timer';

        info.insertBefore(timer, info.firstChild);
      }

      timer.hidden = false;
      timer.setAttribute('data-role', 'time-deal-timer');
      timer.setAttribute('role', 'timer');
      timer.dataset.endDate = timeDealData.endDate;

      this.#createTimerMarkup(timer);
      this.#refreshTimer(timer);
    }

    #createTimerMarkup(timer) {
      if (timer.querySelector('[data-time-part]')) return;

      timer.innerHTML = `
    <span class="time-deal-unit">
      <strong data-time-part="days">00</strong>
      <span>DAY</span>
    </span>

    <i aria-hidden="true">:</i>

    <span class="time-deal-unit">
      <strong data-time-part="hours">00</strong>
      <span>HRS</span>
    </span>

    <i aria-hidden="true">:</i>

    <span class="time-deal-unit">
      <strong data-time-part="minutes">00</strong>
      <span>MIN</span>
    </span>

    <i aria-hidden="true">:</i>

    <span class="time-deal-unit">
      <strong data-time-part="seconds">00</strong>
      <span>SEC</span>
    </span>
  `;
    }

    #parseApiDate(value) {
      if (!/^\d{14}$/.test(value || '')) {
        return null;
      }

      return new Date(
        Number(value.slice(0, 4)),
        Number(value.slice(4, 6)) - 1,
        Number(value.slice(6, 8)),
        Number(value.slice(8, 10)),
        Number(value.slice(10, 12)),
        Number(value.slice(12, 14))
      );
    }

    #refreshTimer(timer) {
      this.#createTimerMarkup(timer);

      const endDate = this.#parseApiDate(
        timer.dataset.endDate
      );

      const diff = endDate
        ? endDate.getTime() - Date.now()
        : 0;

      const timeParts = {
        days: 0,
        hours: 0,
        minutes: 0,
        seconds: 0
      };

      if (diff > 0) {
        const totalSeconds = Math.floor(diff / 1000);

        timeParts.days = Math.floor(
          totalSeconds / 86400
        );

        timeParts.hours = Math.floor(
          (totalSeconds % 86400) / 3600
        );

        timeParts.minutes = Math.floor(
          (totalSeconds % 3600) / 60
        );

        timeParts.seconds =
          totalSeconds % 60;
      }

      Object.entries(timeParts).forEach(
        ([part, value]) => {
          const element = timer.querySelector(
            `[data-time-part="${part}"]`
          );

          if (element) {
            element.textContent = String(value).padStart(2, '0');
          }
        }
      );

      if (diff <= 0) {
        timer.setAttribute(
          'aria-label',
          '타임딜 종료'
        );

        timer.classList.add('is-ended');
        return;
      }

      timer.setAttribute(
        'aria-label',
        `타임딜 종료까지 ${timeParts.days}일 ${timeParts.hours}시간 ${timeParts.minutes}분 ${timeParts.seconds}초`
      );

      timer.classList.remove('is-ended');
    }

    #startTimers() {
      if (this.#timerInterval) {
        clearInterval(this.#timerInterval);
      }

      const refresh = () => {
        document
          .querySelectorAll(
            '[data-role="time-deal-timer"]'
          )
          .forEach((timer) => {
            this.#refreshTimer(timer);
          });
      };

      refresh();

      this.#timerInterval = setInterval(
        refresh,
        1000
      );
    }

    #setLoadingState(elItem, isLoading) {
      if (isLoading) {
        elItem.classList.add(HomeStyleProductUIController.CLASSES.LOADING);
        const elMainSpan = elItem.querySelector(HomeStyleProductUIController.SELECTORS.MAIN_SPAN);
        if (elMainSpan) {
          elMainSpan.innerHTML = this.#createLoadingSkeletonHTML(elMainSpan);
        }
      } else {
        elItem.classList.remove(HomeStyleProductUIController.CLASSES.LOADING);
      }
    }

    #createLoadingSkeletonHTML(elMainSpan) {
      const elMainLinker = elMainSpan.querySelector('a');
      const elMainLinkerEcProduct = elMainLinker?.dataset.ecProduct || '{}';
      const elMainLinkerContents = elMainLinker?.dataset.contents || '';
      const elVisual = elMainSpan.querySelector(HomeStyleProductUIController.SELECTORS.IMAGE_VISUAL);
      const visualHTML = elVisual
        ? elVisual.outerHTML
        : `
          <div class="c-product__visual">
            <div class="c-product__image-wrapper">
              <img class="c-product__image" src="https://www.lge.co.kr/lg5-common/images/icons/noimage.svg" alt="">
            </div>
          </div>
        `;
      const elBadgeContainer = elMainSpan.querySelector(HomeStyleProductUIController.SELECTORS.BADGE_CONTAINER);
      const badgeContainerHTML = elBadgeContainer
        ? elBadgeContainer.outerHTML
        : '<div class="c-product__badge-container"></div>';

      return `
        <a href="#" data-ec-product='${elMainLinkerEcProduct}' data-contents='${elMainLinkerContents}'>
          ${visualHTML}
        </a>
        <div class="c-product__info-container">
          <div class="inner">
            <a href="#" data-ec-product='${elMainLinkerEcProduct}' data-contents='${elMainLinkerContents}'>
              <div class="c-product__info">
                <div class="c-product__brand-name">브랜드명 로딩 중</div>
                <div class="c-product__name">모델명 로딩 중</div>
              </div>
              <div class="c-product__price-area"><p>가격 로딩 중</p></div>
            </a>
            ${badgeContainerHTML}
          </div>
        </div>
      `;
    }

    #renderErrorState(elItem) {
      this.#setLoadingState(elItem, false);
      elItem.classList.add(HomeStyleProductUIController.CLASSES.ERROR);
      const elements = this.#getCardElements(elItem);
      if (elements.brandName) elements.brandName.textContent = '제품 정보 조회 실패';
      if (elements.name) elements.name.textContent = '제품 정보 조회 실패';
      if (elements.priceArea) elements.priceArea.innerHTML = '';
      if (elements.imageWrapper) {
        elements.imageWrapper.innerHTML =
          '<img class="c-product__image" src="https://www.lge.co.kr/lg5-common/images/icons/noimage.svg" alt="제품 정보 조회 실패">';
      }
    }

    #getMockData(productIds) {
      const mockDatabase = {
        G25070000656: {
          goodsNo: "G25070000656",
          goodsNm: "사브르 비스트로 펄리핸들 핑크 디너 4P 세트",
          brandNo: "2500000089",
          brandNm: "사브르",
          soldOutYn: "Y",
          imgPath: "/goods/org/285/250908000060285.jpg",
          imgAlt: "사브르 비스트로 펄리핸들 핑크 디너 4P 세트 메인이미지 1",
          price: { marketPrice: 800000, bestPrice: 100000, cpnDcRate: 15, cardDcRate: 7 }
        },
        G25070005743: {
          goodsNo: "G25070005743",
          goodsNm: "사브르 비스트로 펄리핸들 핑크 디너 4P 세트",
          brandNo: "2500000089",
          brandNm: "사브르",
          soldOutYn: "Y",
          imgPath: "/goods/org/285/250908000060285.jpg",
          imgAlt: "사브르 비스트로 펄리핸들 핑크 디너 4P 세트 메인이미지 1",
          price: { marketPrice: 1500000, bestPrice: 200000, cpnDcRate: 0, cardDcRate: 0 }
        },
        G25070001706: {
          goodsNo: "G25070001706",
          goodsNm: "사브르 비스트로 펄리핸들 핑크 디너 4P 세트",
          brandNo: "2500000089",
          brandNm: "사브르",
          soldOutYn: "N",
          imgPath: "/goods/org/285/250908000060285.jpg",
          imgAlt: "33asdf as dfas df333이미지 1",
          price: { marketPrice: 1045000, bestPrice: 250000, cpnDcRate: 0, cardDcRate: 0 }
        },
      };
      const responseData = productIds.map((id) => mockDatabase[id]).filter(Boolean);
      return new Promise((resolve) => setTimeout(() => resolve(responseData), 300));
    }
  }

  (function () {
    console.log('[HomeStyle] script loaded');

    let initialized = false;
    let uiBound = false;
    let swiperInited = false;

    const remToPx = (rem) => rem * parseFloat(getComputedStyle(document.documentElement).fontSize);

    function bindUIOnce() {
      if (uiBound) return;
      uiBound = true;

      // ✅ 탭-콘텐츠 on 토글 (capture 1회만)
      document.addEventListener('click', function (e) {
        const btn = e.target.closest('[data-home-set-tab] button');
        if (!btn) return;

        e.preventDefault();

        const tabWrap = btn.closest('[data-home-set-tab]');
        const key = tabWrap?.getAttribute('data-home-set-tab');
        if (!key) return;

        const buttons = tabWrap.querySelectorAll('button');
        const idx = Array.prototype.indexOf.call(buttons, btn);

        const scope = tabWrap.closest('section') || document;
        const contentWrap = scope.querySelector(`[data-home-set-cont="${key}"]`);
        if (!contentWrap) return;

        buttons.forEach(b => b.classList.remove('on'));
        btn.classList.add('on');

        const articles = contentWrap.querySelectorAll('article');
        articles.forEach(a => a.classList.remove('on'));
        if (articles[idx]) articles[idx].classList.add('on');
      }, true);

      // ✅ 네임스페이스로만 off (전체 click off 금지)
      $(document).off('click.notice').on('click.notice', '.monthly_home_set .notice_box button', function (e) {
        e.preventDefault();
        $(this).closest('.notice_box').toggleClass('on');
      });

      $(document).off('click.signatureMore')
        .on('click.signatureMore', '#weeklysale .home_set_btn', function (e) {
          e.preventDefault();
          $('#weeklysale .c-product__item').show();
          $(this).hide();
        });

      $(document)
        .off('click.homeSetTab', '[data-tab-btn] > button')
        .on('click.homeSetTab', '[data-tab-btn] > button', function (e) {
          e.preventDefault();

          const $btnWrap = $(this).parent();
          const key = $btnWrap.attr('data-tab-btn');
          const idx = $btnWrap.children('button').index(this);

          const $scope = $btnWrap.closest('section, article, .wrap, .container');
          const $root = $scope.length ? $scope : $(document);

          // 같은 값의 모든 버튼 그룹 동기화
          $root.find('[data-tab-btn]').filter(function () {
            return $(this).attr('data-tab-btn') === key;
          }).each(function () {
            $(this).children('button')
              .removeClass('on')
              .eq(idx).addClass('on');
          });

          // 같은 값의 모든 콘텐츠 그룹 동기화
          $root.find('[data-tab-cont]').filter(function () {
            return $(this).attr('data-tab-cont') === key;
          }).each(function () {
            $(this).children()
              .removeClass('on')
              .eq(idx).addClass('on');
          });
        });

      $(document)
        .off('click.dataToggle')
        .on('click.dataToggle', '[data-toggle]', function (e) {
          e.preventDefault();

          const $this = $(this);
          const key = $this.attr('data-toggle');

          // 자기 자신 토글
          $this.toggleClass('on');

          // 값이 있으면 연결된 컨텐츠도 동일하게 토글
          if (key) {
            $('[data-toggle-cont="' + key + '"]')
              .toggleClass('on', $this.hasClass('on'));
          }
        });

      $(document).on('click', 'button.more_pd_btn', function () {
        const $pd_list = $(this).closest('.c-product');
        $pd_list.toggleClass('short_list');
        window.scrollTo({ top: $pd_list.offset().top - 100, behavior: 'instant' });
      });

      $(document).on('click', '.pd_anchor .pd_anchor_pin', function () {
        const $pd_list = $(this).closest('.pd_anchor');

        $('.pd_anchor').not($pd_list).removeClass('on');
        $pd_list.toggleClass('on');
      });
    }



    function initSwipersOnce() {
      if (swiperInited) return;

      // Swiper 로드 체크 (없으면 그냥 종료)
      if (typeof Swiper === 'undefined') {
        console.warn('[HomeStyle] Swiper is not loaded yet');
        return;
      }

      // 필요한 DOM이 생겼을 때만 init
      const hasBenefits = document.querySelector('#benefits .benefits_info .swiper');
      const hasCrosssale = document.querySelector('#crosssale .nav_type.swiper');
      const hasHomestyling = document.querySelector('#homestyling .swiper');
      const hasInterior = document.querySelector('#interior .swiper');
      const hasHowToApply = document.querySelector('#how_to_apply .swiper'); // ✅ 추가
      const hasAiHomeStyling = document.querySelector('#ai_home_styling .swiper'); // ✅ 추가
      const hasHowToBuy = document.querySelector('#how_to_buy .swiper'); // ✅ 추가
      const hasBrandCollection = document.querySelector('#premium_brand_collection .swiper'); // ✅ 추가
      const hasTimeSale = document.querySelector('#timesale .swiper'); // ✅ 추가
      const hasCategory = document.querySelector('#category .swiper'); // ✅ 추가
      const hasExclusiveProduct = document.querySelector('#exclusive_product .swiper'); // ✅ 추가
      const hasBrandIntroduce = document.querySelector('#brand_introduce .swiper'); // ✅ 추가
      const hasPopularCombination = document.querySelector('#popular_combination .swiper'); // ✅ 추가

      if (!hasBenefits && !hasCrosssale && !hasHomestyling && !hasInterior && !hasHowToApply && !hasAiHomeStyling && !hasHowToBuy && !hasBrandCollection && !hasTimeSale && !hasCategory && !hasExclusiveProduct && !hasBrandIntroduce && !hasPopularCombination) return;

      swiperInited = true;

      // how_to_apply: PC·모바일 공통 적용
      if (hasHowToApply && !hasHowToApply.swiper) {
        new Swiper(hasHowToApply, {
          speed: 800,
          spaceBetween: 10,
          slidesPerView: 1,
          scrollbar: {
            el: '#how_to_apply .scr_bar',
            draggable: true,
          },
        });
      }

      // 1) benefits
      if (hasBenefits) {
        const $benefitsInfo =
          $('#benefits .benefits_info');

        const $benefitTabs =
          $benefitsInfo.find(
            '.home_set_tab button'
          );

        function setBenefitTab(index) {
          $benefitTabs
            .removeClass('on')
            .eq(index)
            .addClass('on');
        }

        swiperBenefits = new Swiper(
          '#benefits .benefits_info .swiper',
          {
            speed: 800,
            spaceBetween: 8,
            slidesPerView: 1.1,

            scrollbar: {
              el: '#benefits .benefits_info .scr_bar',
              draggable: true
            },

            on: {
              init: function () {
                setBenefitTab(this.activeIndex);
              },

              slideChange: function () {
                setBenefitTab(this.activeIndex);
              }
            }
          }
        );

        $benefitTabs
          .off('click.benefitTab')
          .on('click.benefitTab', function (e) {
            e.preventDefault();

            const index =
              $benefitTabs.index(this);

            swiperBenefits.slideTo(index);
          });
      }

      // 2) crosssale
      if (hasCrosssale) {
        new Swiper('#crosssale .nav_type.swiper', {
          speed: 800,
          spaceBetween: 12,
          slidesPerView: 1,
          autoHeight: true,
          scrollbar: {
            el: '#crosssale .nav_type .scr_bar',
            draggable: true,
          },
          navigation: {
            nextEl: '#crosssale .nav_type .nxt',
            prevEl: '#crosssale .nav_type .prv',
          },
          on: {
            init: function () {
              const total = this.slides.length;
              $('#crosssale .nav_type .total').text(total.toString().padStart(2, '0'));
              $('#crosssale .nav_type .crnt').text((this.realIndex + 1).toString().padStart(2, '0'));
            },
            slideChange: function () {
              $('#crosssale .nav_type .crnt').text((this.realIndex + 1).toString().padStart(2, '0'));
              $('#crosssale .nav_type .cp_tab li').removeClass('on').eq(this.realIndex).addClass('on');
            }
          }
        });
      }

      // 3) homestyling
      if (hasHomestyling) {
        new Swiper('#homestyling .swiper', {
          speed: 800,
          spaceBetween: 10,
          slidesPerView: 1,
          pagination: {
            el: '#homestyling .pagi',
            clickable: true,
          },
          navigation: {
            nextEl: '#homestyling .nxt',
            prevEl: '#homestyling .prv',
          },
        });
      }

      // 4) interior
      if (hasInterior) {
        new Swiper('#interior .swiper', {
          speed: 800,
          spaceBetween: 12,
          pagination: {
            el: '#interior .pagi',
            clickable: true,
          },
          navigation: {
            nextEl: '#interior .nxt',
            prevEl: '#interior .prv',
          },
        });
      }

      // 5) Ai Home Styling
      if (hasAiHomeStyling) {
        document.querySelectorAll('#ai_home_styling .swiper').forEach(swiperEl => {
          if (!swiperEl.swiper) {
            new Swiper(swiperEl, {
              slidesPerView: 1,
              speed: 800,
              observer: true,
              observeParents: true,
              scrollbar: {
                el: swiperEl.querySelector('.scr_bar'),
                draggable: true,
              },
            });
          }
        });
      }

      // 6) How to buy
      if (hasHowToBuy) {
        new Swiper('#how_to_buy .swiper', {
          speed: 800,
          spaceBetween: 10,
          slidesPerView: 1,
          scrollbar: {
            el: '#how_to_buy .scr_bar',
            draggable: true,
          },
        });
      }

      // 7) Premium brand collection
      if (hasBrandCollection) {
        new Swiper('#premium_brand_collection .swiper', {
          speed: 800,
          spaceBetween: 10,
          slidesPerView: 1.05,
          scrollbar: {
            el: '#premium_brand_collection .scr_bar',
            draggable: true,
          },
        });
      }

      // 8) Time sale
      if (hasTimeSale) {
        new Swiper('#timesale .swiper', {
          speed: 800,
          slidesPerView: 3,
          scrollbar: {
            el: '#timesale .scr_bar',
            draggable: true,
          },
        });
      }

      // 9) Category 
      if (hasCategory) {
        $('#category .swiper').each(function () {
          const swiperEl = this;
          const scrollbarEl =
            swiperEl.querySelector('.scr_bar');

          // 중복 초기화 방지
          if (swiperEl.swiper) return;

          new Swiper(swiperEl, {
            speed: 800,
            spaceBetween: 6,
            slidesPerView: 3,

            // display:none인 탭 내부 Swiper 대응
            observer: true,
            observeParents: true,

            scrollbar: {
              // 각 Swiper 내부의 스크롤바만 연결
              el: scrollbarEl,
              draggable: true,
            },
          });
        });
      }

      // 10) Exclusive Product 
      if (hasExclusiveProduct) {
        new Swiper('#exclusive_product .swiper', {
          scrollbar: {
            el: '#exclusive_product .scr_bar',
            draggable: true
          },
          speed: 1000,
          slidesPerView: "auto",
          centeredSlides: true,
          loop: true,
          loopedSlides: 5,
        });
      }

      // 11) Brand Introduce
      if (hasBrandIntroduce) {
        document.querySelectorAll('#brand_introduce .swiper').forEach(swiperEl => {
          if (!swiperEl.swiper) {
            new Swiper(swiperEl, {
              slidesPerView: 3,
              spaceBetween: 6,
              speed: 800,
              observer: true,
              observeParents: true,
              scrollbar: {
                el: swiperEl.querySelector('.scr_bar'),
                draggable: true,
              },
            });
          }
        });
      }

      // 12) Popular Combination
      if (hasPopularCombination) {
        document.querySelectorAll('#popular_combination .swiper').forEach(swiperEl => {
          if (!swiperEl.swiper) {
            new Swiper(swiperEl, {
              slidesPerView: 1,
              spaceBetween: 10,
              speed: 800,
              observer: true,
              observeParents: true,
              scrollbar: {
                el: swiperEl.querySelector('.scr_bar'),
                draggable: true,
              },
            });
          }
        });
      }

      console.log('[HomeStyle] Swipers initialized');
    }


    function normalizeBadgePlacementLight() {
      // ✅ Observer에서 할 일은 이것 정도만 (DOM 크게 바꾸지 말기)
      document.querySelectorAll('.c-product__item').forEach(item => {
        const badge = item.querySelector('.c-product__badge--sale');
        const memberPrice = item.querySelector('.c-product__price-item--member');
        if (badge && memberPrice && !memberPrice.contains(badge)) {
          memberPrice.prepend(badge);
        }
      });
    }

    // (function toggleEmptyBadgeContainers() {
    //   function apply() {
    //     document
    //       .querySelectorAll('.c-product__badge-container')
    //       .forEach(el => {
    //         const hasBadge = el.querySelector('.c-product__badge');
    //         el.style.display = hasBadge ? '' : 'none';
    //       });
    //   }

    //   // 최초 실행
    //   apply();

    //   // 이후 DOM 변경 대응
    //   const observer = new MutationObserver(apply);
    //   observer.observe(document.body, {
    //     childList: true,
    //     subtree: true
    //   });
    // })();




    // function initScrollNavTab() {
    //   const $navWrap = $('.navigation_tab');
    //   if (!$navWrap.length) return;

    //   const $nav = $navWrap.find('nav');
    //   const $ul = $navWrap.find('ul');
    //   const $links = $navWrap.find('a');
    //   const $items = $navWrap.find('li');

    //   if (!$links.length) return;

    //   let currentId = '';
    //   let isClickScrolling = false;
    //   let scrollEndTimer = null;
    //   let ticking = false;

    //   // 중복 바인딩 방지
    //   $(window).off('scroll.scrollNavTab');
    //   $navWrap.off('click.scrollNavTab');

    //   function getScrollContainer() {
    //     // 실제 x 스크롤이 걸린 요소를 우선 탐색
    //     const candidates = [
    //       $navWrap.get(0),
    //       $nav.get(0),
    //       $ul.get(0)
    //     ].filter(Boolean);

    //     for (let i = 0; i < candidates.length; i++) {
    //       const el = candidates[i];
    //       if (el.scrollWidth > el.clientWidth) return el;
    //     }

    //     // 못 찾으면 section 자체를 기본값으로
    //     return $navWrap.get(0);
    //   }

    //   function getMoveLeft($li) {
    //     const container = getScrollContainer();
    //     const li = $li.get(0);

    //     if (!container || !li) return 0;

    //     const containerRect = container.getBoundingClientRect();
    //     const liRect = li.getBoundingClientRect();

    //     const currentScrollLeft = container.scrollLeft;
    //     const liCenter = (liRect.left - containerRect.left) + currentScrollLeft + (liRect.width / 2);
    //     const targetLeft = liCenter - (container.clientWidth / 2);

    //     const maxScroll = container.scrollWidth - container.clientWidth;

    //     return Math.max(0, Math.min(targetLeft, maxScroll));
    //   }

    //   function centerTab($li) {
    //     if (!$li.length) return;
    //     const container = getScrollContainer();
    //     container.scrollLeft = getMoveLeft($li); // 즉시 이동
    //   }

    //   function clearActive() {
    //     currentId = '';
    //     $items.removeClass('on');
    //   }

    //   function setActive(id) {
    //     if (!id) {
    //       clearActive();
    //       return;
    //     }

    //     const $targetLi = $links.filter('[href="#' + id + '"]').closest('li');

    //     if (!$targetLi.length) {
    //       clearActive();
    //       return;
    //     }

    //     // 같은 탭이면 클래스 재처리는 생략, 가운데 정렬만 보정
    //     if (currentId === id && $targetLi.hasClass('on')) {
    //       centerTab($targetLi);
    //       return;
    //     }

    //     currentId = id;
    //     $items.removeClass('on');
    //     $targetLi.addClass('on');
    //     centerTab($targetLi);
    //   }

    //   function getCurrentSectionId() {
    //     const scrollTop = $(window).scrollTop();
    //     const offset = 100; // 상단 고정영역 높이에 맞게 조정 가능
    //     let foundId = '';

    //     $links.each(function () {
    //       const href = $(this).attr('href');
    //       const $section = $(href);

    //       if (!$section.length) return;

    //       const top = $section.offset().top - offset;
    //       const bottom = top + $section.outerHeight();

    //       if (scrollTop >= top && scrollTop < bottom) {
    //         foundId = $section.attr('id');
    //       }
    //     });

    //     return foundId;
    //   }

    //   function syncActiveByScroll() {
    //     if (isClickScrolling) return;

    //     const id = getCurrentSectionId();

    //     if (!id) {
    //       clearActive();
    //       return;
    //     }

    //     setActive(id);
    //   }

    //   // 클릭: 탭 on + x축 가운데 + 해당 섹션으로 즉시 이동
    //   $navWrap.on('click.scrollNavTab', 'a', function (e) {
    //     e.preventDefault();

    //     const href = $(this).attr('href');
    //     const $target = $(href);
    //     if (!$target.length) return;

    //     const id = $target.attr('id');

    //     isClickScrolling = true;
    //     clearTimeout(scrollEndTimer);

    //     setActive(id);

    //     $('html, body').stop(true, true).scrollTop($target.offset().top - 80);

    //     scrollEndTimer = setTimeout(function () {
    //       isClickScrolling = false;
    //       syncActiveByScroll();
    //     }, 50);
    //   });

    //   // 스크롤: 현재 섹션 기준으로 탭 on + x축 가운데
    //   $(window).on('scroll.scrollNavTab', function () {
    //     if (ticking) return;

    //     ticking = true;
    //     requestAnimationFrame(function () {
    //       syncActiveByScroll();
    //       ticking = false;
    //     });
    //   });

    //   // 최초 1회
    //   syncActiveByScroll();
    // }


    //261214 네비게이션 탭 수정 (12월 연말결산, 결합할인, 홀리데이 셀렉트)
    function initScrollNavTab() {
      const $navWrap = $('.navigation_tab');
      if (!$navWrap.length) return;

      const $nav = $navWrap.find('nav');
      const $ul = $navWrap.find('ul');
      const $links = $navWrap.find('a');
      const $items = $navWrap.find('li');

      if (!$links.length) return;

      let currentId = '';
      let isClickScrolling = false;
      let isBrowsingTabs = false;
      let scrollEndTimer = null;
      let ticking = false;

      // 중복 바인딩 방지
      $(window).off('scroll.scrollNavTab');
      $navWrap.off('click.scrollNavTab');

      function getScrollContainer() {
        // 실제 x 스크롤이 걸린 요소를 우선 탐색
        const candidates = [
          $ul.get(0),
          $nav.get(0),
          $navWrap.get(0)
        ].filter(Boolean);

        for (let i = 0; i < candidates.length; i++) {
          const el = candidates[i];
          if (el.scrollWidth > el.clientWidth && /^(auto|scroll)$/.test(getComputedStyle(el).overflowX)) return el;
        }

        // 못 찾으면 section 자체를 기본값으로
        return $ul.get(0) || $navWrap.get(0);
      }

      function getMoveLeft($li) {
        const container = getScrollContainer();
        const li = $li.get(0);

        if (!container || !li) return 0;

        const containerRect = container.getBoundingClientRect();
        const liRect = li.getBoundingClientRect();

        const currentScrollLeft = container.scrollLeft;
        const liCenter = (liRect.left - containerRect.left) + currentScrollLeft + (liRect.width / 2);
        const targetLeft = liCenter - (container.clientWidth / 2);

        const maxScroll = container.scrollWidth - container.clientWidth;

        return Math.max(0, Math.min(targetLeft, maxScroll));
      }

      function centerTab($li) {
        if (!$li.length) return;
        const container = getScrollContainer();
        container.scrollTo({ left: getMoveLeft($li), behavior: 'instant' });
      }

      function clearActive() {
        currentId = '';
        $items.removeClass('on');
      }

      function setActive(id, fromClick = false) {
        if (!id) {
          clearActive();
          return;
        }

        const $targetLi = $links.filter('[href="#' + id + '"]').closest('li');

        if (!$targetLi.length) {
          clearActive();
          return;
        }

        // 가로로 탐색 중인 위치를 세로 스크롤이 되돌리지 않도록 유지
        if (currentId === id && $targetLi.hasClass('on')) {
          if (fromClick) centerTab($targetLi);
          return;
        }

        currentId = id;
        $items.removeClass('on');
        $targetLi.addClass('on');
        if (fromClick || !isBrowsingTabs) centerTab($targetLi);
      }

      function getCurrentSectionId() {
        const scrollTop = $(window).scrollTop();
        const offset = 100; // 상단 고정영역 높이에 맞게 조정 가능
        let foundId = '';

        $links.each(function () {
          const href = $(this).attr('href');
          const $section = $(href);

          if (!$section.length) return;

          const top = $section.offset().top - offset;
          const bottom = top + $section.outerHeight();

          if (scrollTop >= top && scrollTop < bottom) {
            foundId = $section.attr('id');
          }
        });

        return foundId;
      }

      function syncActiveByScroll() {
        if (isClickScrolling) return;

        const id = getCurrentSectionId();

        if (!id) {
          clearActive();
          return;
        }

        setActive(id);
      }

      // 마우스 드래그와 휠로 탭을 가로 이동
      const tabBar = $navWrap.get(0);
      if (tabBar) {
        if (tabBar._scrollNavTabCleanup) tabBar._scrollNavTabCleanup();

        let dragArea = null;
        let dragStartX = 0;
        let dragStartScroll = 0;
        let suppressClick = false;
        let lastDragX = 0;
        let lastDragTime = 0;
        let dragVelocity = 0;
        let momentumFrame = null;

        const maxReleaseDelay = 85; // 마지막 움직임 이후 허용 시간(ms)
        const minVelocity = 0.03; // px/ms
        const maxVelocity = 2.5;
        const momentumTime = 220; // 값이 클수록 오래 미끄러짐(ms)

        function stopMomentum() {
          if (momentumFrame === null) return;
          cancelAnimationFrame(momentumFrame);
          momentumFrame = null;
          if (!dragArea && !tabBar.matches(':hover')) isBrowsingTabs = false;
        }

        function startMomentum(area, velocity, lastFrameTime) {
          let position = area.scrollLeft;

          function step(now) {
            const elapsed = Math.max(0, now - lastFrameTime);
            const decay = Math.exp(-elapsed / momentumTime);
            const maxScroll = Math.max(0, area.scrollWidth - area.clientWidth);
            position = Math.max(0, Math.min(position + velocity * momentumTime * (1 - decay), maxScroll));
            area.scrollTo({ left: position, behavior: 'instant' });

            velocity *= decay;
            lastFrameTime = now;
            if (position <= 0 || position >= maxScroll || Math.abs(velocity) < minVelocity) {
              stopMomentum();
              return;
            }
            momentumFrame = requestAnimationFrame(step);
          }

          momentumFrame = requestAnimationFrame(step);
        }

        function onMouseDown(e) {
          if (e.button !== 0) return;
          stopMomentum();
          suppressClick = false;
          const area = getScrollContainer();
          if (area.scrollWidth <= area.clientWidth) return;
          dragArea = area;
          dragStartX = e.clientX;
          dragStartScroll = area.scrollLeft;
          lastDragX = e.clientX;
          lastDragTime = performance.now();
          dragVelocity = 0;
        }

        function onMouseMove(e) {
          if (!dragArea) return;
          if (!(e.buttons & 1)) {
            onBlur();
            return;
          }
          const distance = e.clientX - dragStartX;
          if (!suppressClick && Math.abs(distance) <= 4) return;
          suppressClick = true;
          isBrowsingTabs = true;
          e.preventDefault();

          if (e.clientX !== lastDragX) {
            const now = performance.now();
            const elapsed = now - lastDragTime;
            const velocity = (lastDragX - e.clientX) / Math.max(8, elapsed);
            const boundedVelocity = Math.max(-maxVelocity, Math.min(velocity, maxVelocity));

            dragVelocity = elapsed > maxReleaseDelay || dragVelocity * boundedVelocity <= 0
              ? boundedVelocity
              : dragVelocity * 0.35 + boundedVelocity * 0.65;
            lastDragX = e.clientX;
            lastDragTime = now;
          }

          dragArea.scrollTo({ left: dragStartScroll - distance, behavior: 'instant' });
        }

        function onMouseUp(e) {
          if (e.button !== 0 || !dragArea) return;
          const area = dragArea;
          const now = performance.now();
          dragArea = null;

          if (suppressClick && now - lastDragTime <= maxReleaseDelay
            && Math.abs(dragVelocity) >= minVelocity
            && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            startMomentum(area, dragVelocity, now);
          } else if (!tabBar.matches(':hover')) {
            isBrowsingTabs = false;
          }
        }

        function onBlur() {
          dragArea = null;
          stopMomentum();
          isBrowsingTabs = false;
        }

        function onDragStart(e) {
          if (dragArea) e.preventDefault();
        }

        function onMouseLeave() {
          if (!dragArea && momentumFrame === null) isBrowsingTabs = false;
        }

        function onClickCapture(e) {
          if (!suppressClick || e.detail === 0) {
            stopMomentum();
            return;
          }
          suppressClick = false;
          e.preventDefault();
          e.stopImmediatePropagation();
        }

        function onWheel(e) {
          stopMomentum();
          if (e.ctrlKey || e.shiftKey || e.defaultPrevented || !e.cancelable) return;
          const mode = e.deltaMode;
          if (!e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
          const area = getScrollContainer();
          const maxScroll = area.scrollWidth - area.clientWidth;
          if (maxScroll <= 0) return;

          isBrowsingTabs = true;
          const left = area.scrollLeft;
          if ((e.deltaY < 0 && left <= 0) || (e.deltaY > 0 && left >= maxScroll - 0.5)) return;

          const lineHeight = parseFloat(getComputedStyle(area).lineHeight) || 16;
          const delta = e.deltaY * (mode === 1 ? lineHeight : mode === 2 ? window.innerHeight : 1);
          const nextLeft = Math.max(0, Math.min(left + delta, maxScroll));
          e.preventDefault();
          area.scrollTo({ left: nextLeft, behavior: 'instant' });

          // 끝에 닿은 휠 입력의 남은 이동량은 페이지에 전달
          const remaining = delta - (nextLeft - left);
          if (Math.abs(remaining) >= 1) window.scrollBy({ top: remaining, behavior: 'instant' });
        }

        tabBar.addEventListener('mousedown', onMouseDown);
        tabBar.addEventListener('dragstart', onDragStart);
        tabBar.addEventListener('mouseleave', onMouseLeave);
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
        window.addEventListener('blur', onBlur);
        tabBar.addEventListener('click', onClickCapture, true);
        tabBar.addEventListener('wheel', onWheel, { passive: false });
        tabBar._scrollNavTabCleanup = function () {
          onBlur();
          tabBar.removeEventListener('mousedown', onMouseDown);
          tabBar.removeEventListener('dragstart', onDragStart);
          tabBar.removeEventListener('mouseleave', onMouseLeave);
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
          window.removeEventListener('blur', onBlur);
          tabBar.removeEventListener('click', onClickCapture, true);
          tabBar.removeEventListener('wheel', onWheel);
        };
      }

      // 클릭: 탭 on + x축 가운데 + 해당 섹션으로 즉시 이동
      $navWrap.on('click.scrollNavTab', 'a', function (e) {
        e.preventDefault();

        const href = $(this).attr('href');
        const $target = $(href);
        if (!$target.length) return;

        const id = $target.attr('id');

        isClickScrolling = true;
        isBrowsingTabs = false;
        clearTimeout(scrollEndTimer);

        setActive(id, true);

        $('html, body').stop(true, true).scrollTop($target.offset().top - 80);

        scrollEndTimer = setTimeout(function () {
          isClickScrolling = false;
          syncActiveByScroll();
        }, 50);
      });

      // 스크롤: 현재 섹션 기준으로 탭 on + x축 가운데
      $(window).on('scroll.scrollNavTab', function () {
        if (ticking) return;

        ticking = true;
        requestAnimationFrame(function () {
          syncActiveByScroll();
          ticking = false;
        });
      });

      // 최초 1회
      syncActiveByScroll();
    }
    //261214 네비게이션 탭 수정 끝


    function initHomeStyle() {
      if (initialized) return;

      const targets = document.querySelectorAll('[data-home-style-product]');
      const hasAutoTimeSale = document.querySelector(
        '#timesale .timesale_list > .swiper-wrapper'
      );

      if (!targets.length && !hasAutoTimeSale) {
        console.log('[HomeStyle] product DOM not found yet');
        return;
      }

      initialized = true;
      console.log('[HomeStyle] init HomeStyleProductUIController');
      new HomeStyleProductUIController();

      bindUIOnce();
      initSwipersOnce();
      initScrollNavTab(); // 추가


      (() => {
        const ITEM_SEL = '.c-product__list.ty_row .c-product__item';
        const BADGE_SEL = '.c-product__badge-container';

        const TARGETS = [
          { itemClass: 'lge__item', targetSel: '.c-product__price-item--final' },
          { itemClass: 'homestyle_item', targetSel: '.c-product__price-item--member' },
        ];

        function pickBadgeContainer(item) {
          // ✅ “원본 badge-container”는 보통 info inner 마지막에 있음 (그걸 우선 이동)
          return (
            item.querySelector('.c-product__info-container .inner > .c-product__badge-container') ||
            item.querySelector('.c-product__info-container .inner .c-product__badge-container') ||
            item.querySelector(BADGE_SEL)
          );
        }

        function getTarget(item) {
          for (const rule of TARGETS) {
            if (item.classList.contains(rule.itemClass)) {
              return item.querySelector(rule.targetSel);
            }
          }
          return null; // 해당 없음
        }

        function moveOne(item) {
          const target = getTarget(item);
          if (!target) return false;

          const badge = pickBadgeContainer(item);
          if (!badge) return false;

          // 이미 target 안에 있으면 "맨 마지막"으로만 보정
          if (target.contains(badge)) {
            if (target.lastElementChild !== badge) {
              target.appendChild(badge);
            }
            badge.dataset.moved = 'true';
            return true;
          }

          target.appendChild(badge);
          badge.dataset.moved = 'true';
          return true;
        }

        function moveAll() {
          const items = document.querySelectorAll(ITEM_SEL);
          if (!items.length) return;

          items.forEach(moveOne);
        }

        // ✅ DOM/렌더 타이밍 대응: rAF로 묶어서 1프레임에 1번만 실행
        let rafId = null;
        const schedule = () => {
          if (rafId) cancelAnimationFrame(rafId);
          rafId = requestAnimationFrame(() => {
            rafId = null;
            moveAll();
          });
        };

        // 1) 최초 1회
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', schedule, { once: true });
        } else {
          schedule();
        }

        // 2) API 렌더/priceArea 갱신/리스트 이동 등 DOM 변경 대응
        const obs = new MutationObserver((muts) => {
          // badge/price 관련 변경만 있을 때만 스케줄
          const touched = muts.some((m) => {
            const t = m.target;
            if (!t || t.nodeType !== 1) return false;

            // item 내부 변경이거나, badge/price 관련 노드가 추가/변경된 경우만
            return (
              t.closest?.(ITEM_SEL) ||
              t.querySelector?.(BADGE_SEL) ||
              t.querySelector?.('.c-product__price-item--final') ||
              t.querySelector?.('.c-product__price-item--member')
            );
          });

          if (touched) schedule();
        });

        obs.observe(document.body, { childList: true, subtree: true });

        // 3) 안전장치(옵션): 특정 타이밍 이슈 있을 때만 살리고, 필요 없으면 삭제 가능
        //   - mixed 이동/Swiper 초기화 등으로 늦게 DOM이 완성되는 케이스 대비
        let tries = 0;
        const maxTries = 40;     // 40 * 200ms = 8초
        const interval = setInterval(() => {
          tries++;
          schedule();
          if (tries >= maxTries) clearInterval(interval);
        }, 200);
      })();

      function initMoveMixedItemsOnce() {
        // 중복 실행 방지
        if (window.__mixedMoveInited) return;
        window.__mixedMoveInited = true;

        function moveLGEItemsByMixedKey() {
          const sources = document.querySelectorAll('.lge_mixed__list[data-mixed-key]');
          if (!sources.length) return false;

          let movedAny = false;

          sources.forEach((source) => {
            // Swiper loop duplicate 슬라이드 제외
            if (source.closest('.swiper-slide-duplicate')) return;

            const key = source.getAttribute('data-mixed-key');
            if (!key) return;

            const target = document.querySelector(
              `.mixed__list[data-mixed-key="${key}"] .c-product__list`
            );
            const sourceList = source.querySelector('.c-product__list');
            if (!target || !sourceList) return;

            const items = Array.from(sourceList.querySelectorAll('.c-product__item'));
            if (!items.length) return;

            const indexCountMap = {};

            items.forEach((li) => {
              const indexAttr = li.getAttribute('data-lge-index');
              let insertIndex = target.children.length;

              if (indexAttr) {
                const baseIndex = parseInt(indexAttr, 10) - 1;
                indexCountMap[baseIndex] = indexCountMap[baseIndex] || 0;
                insertIndex = baseIndex + indexCountMap[baseIndex];
                indexCountMap[baseIndex]++;
              }

              const refNode = target.children[insertIndex] || null;
              target.insertBefore(li, refNode);
            });

            source.style.display = 'none';
            movedAny = true;
          });

          return movedAny;
        }

        // 렌더/Swiper 타이밍 대응: 여러 번 시도
        let tryCount = 0;
        const maxTry = 60;

        const interval = setInterval(() => {
          tryCount++;
          const moved = moveLGEItemsByMixedKey();
          if (moved || tryCount >= maxTry) clearInterval(interval);
        }, 200);
      }

      initMoveMixedItemsOnce();

      // ✅ popular_combination: A + B => C (API 렌더 이후 자동 반영)
      (() => {
        const ROOT_SEL = '#popular_combination';
        const A_SEL = '.c-product__price-value--final strong';
        const B_SEL = '.c-product__price-value--member strong';
        const C_SEL = '.final_price strong';

        // "1,510,000원" / "24,201,200" / "₩1,000,000" 같은 문자열 -> number
        function parseKRW(text) {
          if (text == null) return null;
          const cleaned = String(text)
            .replace(/\s+/g, '')          // 공백 제거
            .replace(/[^\d\-]/g, '');     // 숫자/마이너스 제외 전부 제거(콤마, 원, ₩, 기타 문자 제거)

          if (!cleaned || cleaned === '-') return null;
          const n = Number(cleaned);
          return Number.isFinite(n) ? n : null;
        }

        // number -> "1,234,567" 포맷
        function formatKRW(num) {
          return new Intl.NumberFormat('ko-KR').format(num);
        }

        function ensureC(article) {
          let c = article.querySelector(C_SEL);
          if (!c) {
            c = document.createElement('div');
            c.className = C_SEL.replace('.', ''); // "C"
            // 원하는 위치에 꽂기: 기본은 B 다음
            const b = article.querySelector(B_SEL);
            if (b && b.parentNode) b.insertAdjacentElement('afterend', c);
            else article.appendChild(c);
          }
          return c;
        }

        function calcOnce() {
          const root = document.querySelector(ROOT_SEL);
          if (!root) return false;

          const articles = root.querySelectorAll('article');
          if (!articles.length) return false;

          let updated = 0;

          articles.forEach(article => {
            const aEl = article.querySelector(A_SEL);
            const bEl = article.querySelector(B_SEL);
            if (!aEl || !bEl) return;

            const a = parseKRW(aEl.textContent);
            const b = parseKRW(bEl.textContent);

            // 아직 숫자 안들어온 상태면 스킵
            if (a == null || b == null) return;

            const sum = a + b;
            const cEl = ensureC(article);

            // 이미 같은 값이면 불필요 업데이트 방지
            const prev = parseKRW(cEl.textContent);
            if (prev === sum) return;

            cEl.textContent = formatKRW(sum);
            cEl.dataset.sumReady = 'true';
            updated++;
          });

          // 하나라도 업데이트 했으면 true
          return updated > 0;
        }

        // ✅ 초기 시도 + DOM 변동(API 렌더) 대응
        let rafId = null;
        function scheduleCalc() {
          if (rafId) cancelAnimationFrame(rafId);
          rafId = requestAnimationFrame(() => {
            rafId = null;
            calcOnce();
          });
        }

        // 1) DOMContentLoaded 이후 한 번
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', scheduleCalc);
        } else {
          scheduleCalc();
        }

        // 2) API 렌더/텍스트 변경 이후 자동 반영
        const observer = new MutationObserver((mutations) => {
          // popular_combination 내부 변경만 잡기
          const root = document.querySelector(ROOT_SEL);
          if (!root) return;

          // 변경이 root 내부에서 발생했는지 대충 필터
          const touched = mutations.some(m => root.contains(m.target));
          if (touched) scheduleCalc();
        });

        observer.observe(document.body, {
          childList: true,
          subtree: true,
          characterData: true
        });

        // 3) 안전장치: 일정 시간 안에 들어오면 계산 (원치 않으면 삭제)
        let tries = 0;
        const maxTries = 60; // 60 * 200ms = 12초
        const interval = setInterval(() => {
          tries++;
          const done = calcOnce();
          if (done || tries >= maxTries) clearInterval(interval);
        }, 200);
      })();

      // ✅ MutationObserver는 "가벼운 보정" + "swiper 로딩 지연 대응" 용도로만
      const observer = new MutationObserver(() => {
        normalizeBadgePlacementLight();
        initSwipersOnce();
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initHomeStyle);
    } else {
      initHomeStyle();
    }

    const domObserver = new MutationObserver(() => {
      if (initialized) return;
      initHomeStyle();
    });
    domObserver.observe(document.body, { childList: true, subtree: true });
  })();

  // URL의 #아이디 또는 %23아이디 영역으로 이동
  // ?tab_숫자가 있으면 해당 영역의 탭까지 자동 활성화
  function moveToTarget() {
    const exhibitionId =
      new URLSearchParams(window.location.search)
        .get('exhibitionId') || '';

    /**
     * 일반적인 주소
     * #category?tab_2
     * #brand_sale?tab_3
     */
    const hashValue =
      window.location.hash.slice(1);

    /**
     * OMS에서 보정된 주소
     * exhibitionId=2609001733%23category?tab_2
     * exhibitionId=2609001733%23brand_sale?tab_3
     */
    const embeddedHash =
      exhibitionId.includes('#')
        ? exhibitionId.split('#').slice(1).join('#')
        : '';

    const targetValue =
      hashValue || embeddedHash;

    if (!targetValue) return;

    /**
     * brand_sale?tab_3
     *
     * targetId: brand_sale
     * tabValue: tab_3
     */
    const targetParts =
      targetValue.split('?');

    const targetId =
      targetParts[0];

    const tabValue =
      targetParts[1] || '';

    const target =
      document.getElementById(targetId);

    if (!target) return;

    /**
     * tab_1 → index 0
     * tab_2 → index 1
     * tab_3 → index 2
     */
    let tabIndex = 0;

    const tabMatch =
      tabValue.match(/^tab_(\d+)$/);

    if (tabMatch) {
      tabIndex =
        Number(tabMatch[1]) - 1;
    }

    /**
     * 탭 설정
     */
    const tabSettings = {
      category: {
        buttonSelector:
          '.home_set_tab[data-tab-btn="B"] > button',

        contentSelector:
          '.pd_list[data-tab-cont="B"] > .swiper'
      },

      brand_sale: {
        buttonSelector:
          '.img_tab button',

        contentSelector:
          '.pd_list .c-product'
      }
    };

    const tabSetting =
      tabSettings[targetId];

    /**
     * category 또는 brand_sale인 경우
     * URL에 맞춰 탭 활성화
     */
    if (tabSetting) {
      const $target =
        $('#' + targetId);

      const $buttons =
        $target.find(
          tabSetting.buttonSelector
        );

      const $contents =
        $target.find(
          tabSetting.contentSelector
        );

      /**
       * 존재하지 않는 탭 번호 방지
       */
      if (
        tabIndex < 0 ||
        tabIndex >= $buttons.length ||
        tabIndex >= $contents.length
      ) {
        tabIndex = 0;
      }

      /**
       * 탭 버튼 on 처리
       */
      $buttons
        .removeClass('on')
        .attr('aria-selected', 'false');

      $buttons
        .eq(tabIndex)
        .addClass('on')
        .attr('aria-selected', 'true');

      /**
       * 연결된 콘텐츠 on 처리
       */
      $contents.removeClass('on');

      const $activeContent =
        $contents
          .eq(tabIndex)
          .addClass('on');

      /**
       * 활성화된 콘텐츠가 Swiper라면
       * 너비와 스크롤바 재계산
       */
      requestAnimationFrame(function () {
        let swiperInstance = null;

        /**
         * 활성 콘텐츠 자체가 Swiper인 경우
         */
        if ($activeContent[0]?.swiper) {
          swiperInstance =
            $activeContent[0].swiper;
        }

        /**
         * 활성 콘텐츠 내부에 Swiper가 있는 경우
         */
        if (!swiperInstance) {
          const swiperElement =
            $activeContent
              .find('.swiper')
              .get(0);

          swiperInstance =
            swiperElement?.swiper;
        }

        if (!swiperInstance) return;

        swiperInstance.update();
        swiperInstance.slideTo(0, 0);

        if (swiperInstance.scrollbar) {
          swiperInstance.scrollbar.updateSize();
        }
      });
    }

    /**
     * 상품 API 및 이미지 렌더링 시간을 고려해
     * 300ms 후 해당 영역으로 이동
     */
    setTimeout(function () {
      $('html, body').scrollTop(
        $(target).offset().top - 80
      );
    }, 300);
  }

  if (document.readyState === 'complete') {
    moveToTarget();
  } else {
    window.addEventListener(
      'load',
      moveToTarget,
      { once: true }
    );
  }
})();