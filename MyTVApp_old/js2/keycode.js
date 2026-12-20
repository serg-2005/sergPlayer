
function gV(v,ind1){
	try{
		if(typeof v=="undefined") return "";
		if(v==null) return "";
		if(ind1!=null) return gV(v[ind1]);
		return v;
	}
	catch(e){
		return "";
	}
}

var menuSel=0,menuSubSel=-2,doubleTimer=null,doubleEvent=0,mmes=0,runtime=0,oInset=[];

var tvKey,uaJ="",xVol=80;
var app_cors=false,app_cors_once=false,piframe=false,hashR=false,ifrrw=false,ifrreaded=false,xhr_referer=2;
var tmpl_button='<div style="text-align:center;height:26px;margin:4px; font-size: 23px;   border-radius: 5px;     padding: 5px 16px 6px;    color: #111;    background: rgb(232, 240, 254);">$title</div>';
var tmpl_info="<div style='position:absolute;top:550px;left:870px;width: 400px;'><div style='min-height: 80px;border-radius:5px;padding:5px; background: #546266;color: #fff;font-size:22px;width: 380px;'>info</div><span style='border: 10px solid transparent; border-bottom: 10px solid #546266; border-left: 10px solid #546266;margin-top:-20px;float:right;'></span></div>";
var tmpl_box='<div style="width: 200px;margin:4px 2px; padding-left: 8px; padding-right: 8px; font-size:21px;word-break: break-word;">'+	
				'<img src="$logo_30x30" style="float: left;width:41px;margin:3px;" />'+
		'		<div style="font-weight:bold;">'+
		'			$title'+
	'				</div><div style="catalog-card-creator">'+
	'					$description'+
	'				</div>'+
			'</div>';
var tmpl_box2='<div style="height:75px;font-style: italic;width: 180px;margin:4px 1px; padding-left: 2px; padding-right: 2px; font-size:21px;word-break: break-all;text-align:center;">'+	
'<img src="$logo_30x30" style="float: left;width:41px;margin:2px;" />'+
'		<div style="font-weight:normal;">'+
'			$title'+
'				</div>'+
'</div>';
var tmpl_box3='<div style="height:75px;font-style: italic;width: 125px;margin:4px 1px; padding-left: 8px; padding-right: 8px; font-size:21px;    word-break: break-all;text-align:center;">'+
'		<div style="font-weight:normal;">'+
'			$title'+
'				</div>'+
'</div>';
var labelStart="font-size: 90%;text-align: left;margin-left: -1%;margin-top:3px;    font-style: italic;";
var startL=["omnibox","spider","fav","top","service"];
var startN={"omnibox":"_FPOmnibox address bar and search_","spider":"_FPBeginner_","fav":"_FPFavorites_","top":"_FPHistory_","service":"_FPLocal_"};
var startT={"omnibox":"","spider":"<div style='"+labelStart+"'>_FPBeginner_</div>","fav":"<div style='"+labelStart+"'>_FPFavorites_</div>","service":"<div style='"+labelStart+"'>_FPLocal_</div>","top":"<div style='"+labelStart+"'>_FPHistory_</div>"};

var model="none",platform="";
function onfly(){
	if($_("statbar2")==null){
		var div   = document.createElement('div');
		div.id="statbar2";
		div.style.bottom="0px";
		div.style.height="20px";
		div.style.left="0px";
		div.style.display="none";;
		div.style.overflow="hidden";
		div.style.width="100%";
		div.style.zIndex="0";
		//div.style.padding="1px 3px 0px 3px";
		div.style.fontSize="16px";
		div.style.position="absolute";
		div.style.whiteSpace="nowrap";
		document.getElementsByTagName('body')[0].appendChild(div);	
	}
}


if(typeof box_low2=="undefined") var box_low2=false;
if(typeof showfon=="undefined") var showfon=true;
if(typeof ipG=="undefined") var ipG="";
if(typeof ipCountry=="undefined") var ipCountry="";
//box_low2=true;
var actual_img=false;
if(typeof version_local_files=="undefined") version_local_files=0;
if(typeof version_local_js=="undefined") version_local_js=0;


var box_client="ForkXMLviewer",pluginAPI=null;
var is_tizen=0;

if(document.location.href.indexOf("dns=")>0) var uadns=document.location.href.split("dns=")[1];
else if(typeof dns !="undefined") uadns=dns;
else uadns="";
if(typeof Common!="undefined"){
	try{
		var widgetAPI = new Common.API.Widget();
		var pluginAPI = new Common.API.Plugin();
		plaginAudio = $_("pluginAudio");
		PL_NNAVI_STATE_BANNER_NONE = 0;
		PL_NNAVI_STATE_BANNER_VOL = 2;
		PL_NNAVI_STATE_BANNER_VOL_CH = 2;
		console.log=function(a){alert(a);};
	}
	catch(e){pluginAPI=null}
}
if(typeof andr!="undefined") {
	model=platform=uaJ="android-device";
	app_cors=true;
}
else if(typeof window.tizen!="undefined") {
	is_tizen=1;
	model=platform=uaJ="tizen";
	app_cors=true;
}
else if(pluginAPI!=null) {
	model="maple";
	platform=uaJ="sams";
	app_cors=true;
}
else if(ua.match(/mag200/)) {model=uaJ="mag";app_cors=true;}
else if(ua.match(/dune/)) {model=uaJ="dune";app_cors=true;}
else if(ua.match(/android/)) {	model=uaJ="android"; }
else if(ua.match(/hisense/i)) model=uaJ="hisense";
else if(ua.match(/webos.tv-201(5|6|7|8|9)/)) {uaJ="lgw2";model="webos";}
else if(ua.match(/webos/)) {uaJ="lgw";model="webos";}
else if(ua.match(/webappmanager/)) {model="lgusb";uaJ="lg";}
else if(ua.match(/lg simplesmart/)) {uaJ="lg";model="lgsimple";}
else if(ua.match(/netcast|lge;/)) {model="netcast";uaJ="lg";}
else if(ua.match(/philips/)) model=uaJ="ph";
else if(ua.match(/technisat/)||ua.match(/sh4;.*presto/)) {model=uaJ="spark"; app_cors=true;box_low2=true;showfon=false;}
else if(ua.match(/sony|bravia/)) model=uaJ="sony";
else if(ua.match(/skyworth/i)) model=uaJ="skyworth";
else if(ua.match(/iphone|ipad/i)) model=uaJ="iphone";
else if(ua.match(/vestel/i)) model=uaJ="vestel";
else if(ua.match(/playstation/)) {model="sonyplaystation";uaJ="sony";}
else if(ua.match(/bravia/)){model="sonybravia"; uaJ="sony";}
else if(ua.match(/inettvbrowser/)) model=uaJ="sony";
else if(ua.match(/viera/)) model=uaJ="pa";
else if(ua.match(/toshiba/)) model=uaJ="ts";
else if(ua.match(/polaroid|sharp|sraf/i)) {model=uaJ="sharp";}
else if(ua.match(/ucbrowser/)) model="uc";
else if(ua.match(/netrange/)) model="netrange";
else if(ua.match(/hbbtv/)) model="hbbtv";
else if(ua.match(/tcl/)) model="tcl";
else if(ua.match(/opera tv/)) model="operatv";
else if(ua.match(/nettv/)) model="nettv";
else if(ua.match(/qtembedded;/)) model="qtembedded";
else if(ua.match(/tizen/)) model=uaJ="webtizen";
else if(ua.match(/pixel/)) model=uaJ="pixel";
else if(ua.match(/sbertv/)) model=uaJ="sbertv";
else if(ua.match(/smart tv|tvbrowser/)) model=uaJ="tvbrowser";
else if(ua.match(/(smart-tv|maple|navi|lg|tv store)/)) {model="yes"+ua.match(/(smart-tv|maple|navi|lg|tv store)/)[1].replace("-","_"); models="yes";}
else if(gV(window,"tFlp")) model=uaJ="v_"+tFlp;
else{
	platform="no";
}
if(ua.match(/firefox\/2\.5/)) {box_low2=true;showfon=false;}
var lg_uid="",lg_model="",lg_v="";
if(typeof glg_uid != "undefined" && gV(glg_uid)!="") {
	platform=model="lgusb";
	lg_uid=glg_uid;
}
if(typeof loader_platform != "undefined") {
	if(loader_platform=="lg_webos") { model="lgusb"; app_cors=true; uaJ="lgw"; }
	else if(loader_platform=="lg_netcast") { app_cors=true; uaJ="lg"; model="lgusb"; }
}
else loader_platform="";

var app_cors_referer=app_cors_orig=app_cors;
if(platform=="tizen") app_cors_referer=0;
if(platform!="sams"&&platform!="tizen"&&uaJ!="mag"&&uaJ!="dune"&&uaJ!="android-device") hashR=true;

var innerW,innerH;
function getwh(){
	console.trace();
	if(platform=="sams"){
		innerW=1280;
		innerH=720;	
	}
	else {
		innerW=window.innerWidth
		innerH=window.innerHeight;
	}
}



	
function $_(id){
	var x=document.getElementById(id);
	if(x==null&&document.getElementById("site")!=null){
		x=document.getElementById("site").contentWindow.document.getElementById(id);
	}
	if(x==null&&document.getElementById("playerjs2")!=null){
		x= document.getElementById("playerjs2").contentWindow.document.getElementById(id);
	}
	return x;
}

if(box_low==null) var box_low=false;
function css_w(n, m, k) {
    return n;
}
function css_wh(n, m, k) {
	 return n;
}
var scmdf=true;
function loadinfo(s){
	try{
		statusbar(s);
	}
	catch(e){}
	//$_("startcmd").innerHTML=startcmd;
}

if(platform=="sams"){
	try{
	tvKey = new Common.API.TVKeyValue();
	var VK_ENTER					= tvKey.KEY_ENTER;
	var VK_PAUSE					= tvKey.KEY_PAUSE;
	var VK_PAGE_UP					= tvKey.KEY_CH_UP;
	var VK_PAGE_DOWN				= tvKey.KEY_CH_DOWN;
	var VK_LEFT						= tvKey.KEY_LEFT;
	var VK_UP						= tvKey.KEY_UP;
	var VK_RIGHT					= tvKey.KEY_RIGHT;
	var VK_DOWN						= tvKey.KEY_DOWN;

	var VK_0						= tvKey.KEY_0;
	var VK_1						= tvKey.KEY_1;
	var VK_2						= tvKey.KEY_2;
	var VK_3						= tvKey.KEY_3;
	var VK_4						= tvKey.KEY_4;
	var VK_5						= tvKey.KEY_5;
	var VK_6						= tvKey.KEY_6;
	var VK_7						= tvKey.KEY_7;
	var VK_8						= tvKey.KEY_8;
	var VK_9						= tvKey.KEY_9;
	var VK_NUMPAD_0					= 96;
	var VK_NUMPAD_1					= 97;
	var VK_NUMPAD_2					= 98;
	var VK_NUMPAD_3					= 99;
	var VK_NUMPAD_4					= 100;
	var VK_NUMPAD_5					= 101;
	var VK_NUMPAD_6					= 102;
	var VK_NUMPAD_7					= 103;
	var VK_NUMPAD_8					= 104;
	var VK_NUMPAD_9					= 105;

	var VK_A						= 90;
	var VK_B						= 66;
	var VK_C						= 67;
	var VK_D						= 68;
	var VK_E						= 69;
	var VK_G						= 71;
	var VK_H						= 72;
	var VK_I						= 73;
	var VK_J						= 74;
	var VK_K						= 75;
	var VK_O						= 79;
	var VK_Q						= 81;
	var VK_R						= 82;
	var VK_S						= 83;
	var VK_T						= 84;
	var VK_U						= 85;
	var VK_V						= 86;
	var VK_W						= 87;
	var VK_X						= 88;
	var VK_Y						= 89;
	var VK_Z						= 90;

	var VK_RED						= tvKey.KEY_RED;
	var VK_GREEN					= tvKey.KEY_GREEN;
	var VK_YELLOW					= tvKey.KEY_YELLOW;
	var VK_BLUE						= tvKey.KEY_BLUE;
	var VK_FAST_FWD					= tvKey.KEY_FF;
	var VK_REWIND					= tvKey.KEY_RW;
	var VK_STOP						= tvKey.KEY_STOP;
	var VK_PLAY						= tvKey.KEY_PLAY;
	var VK_MUTE						= tvKey.KEY_MUTE;
	var VK_INFO						= tvKey.KEY_INFO;
	var VK_BACK						= tvKey.KEY_RETURN;
	var VK_EXIT						= tvKey.KEY_EXIT;
	var VK_TOOLS					= tvKey.KEY_TOOLS;

	var KEY_VOLUME_PLUS = 77;
	var KEY_VOLUME_MINUS = 76;
	}
	catch(e){platform="tizen";}
}

if(platform!="sams"){
var VK_ENTER					= 13;
var VK_PAUSE					= 19;
var VK_PAGE_UP					= 33;
var VK_PAGE_DOWN				= 34;
var VK_LEFT						= 37;
var VK_UP						= 38;
var VK_RIGHT					= 39;
var VK_DOWN						= 40;

var VK_HID_BACK					= 8;
var VK_HID_HOME					= 36;
var VK_HID_END					= 35;
var VK_HID_INSERT				= 45;
var VK_HID_DEL					= 46;
var VK_HID_ESC					= 461;
var VK_HID_CTRL					= 17;
var VK_HID_ALT					= 18;
var VK_HID_RT_ALT				= 21;

var VK_CAPS_LOCK				= 20;
var VK_SHIFT					= 16;
var VK_LANG_SEL					= 229;

var VK_0						= 48;
var VK_1						= 49;
var VK_2						= 50;
var VK_3						= 51;
var VK_4						= 52;
var VK_5						= 53;
var VK_6						= 54;
var VK_7						= 55;
var VK_8						= 56;
var VK_9						= 57;

var VK_NUMPAD_0					= 96;
var VK_NUMPAD_1					= 97;
var VK_NUMPAD_2					= 98;
var VK_NUMPAD_3					= 99;
var VK_NUMPAD_4					= 100;
var VK_NUMPAD_5					= 101;
var VK_NUMPAD_6					= 102;
var VK_NUMPAD_7					= 103;
var VK_NUMPAD_8					= 104;
var VK_NUMPAD_9					= 105;


var VK_GRAVE					= 192;
var VK_DASH						= 189;
var VK_EQUAL					= 187;
var VK_BACK_SLASH				= 220;
var VK_LEFT_BLACKET				= 219;
var VK_RIGHT_BLACKET			= 221;
var VK_SEMICOLON				= 186;
var VK_APOSTROPHE				= 222;
var VK_COMMA					= 188;
var VK_PERIOD					= 190;
var VK_SLASH					= 191;
var VK_SPACE_BAR				= 32;

var VK_A						= 65;
var VK_B						= 66;
var VK_C						= 67;
var VK_D						= 68;
var VK_E						= 69;
var VK_F						= 70;
var VK_G						= 71;
var VK_H						= 72;
var VK_I						= 73;
var VK_J						= 74;
var VK_K						= 75;
var VK_L						= 76;
var VK_M						= 77;
var VK_N						= 78;
var VK_O						= 79;
var VK_P						= 80;
var VK_Q						= 81;
var VK_R						= 82;
var VK_S						= 83;
var VK_T						= 84;
var VK_U						= 85;
var VK_V						= 86;
var VK_W						= 87;
var VK_X						= 88;
var VK_Y						= 89;
var VK_Z						= 90;

var VK_RED						= 403;
var VK_GREEN					= 404;
var VK_YELLOW					= 405;
var VK_BLUE						= 406;
var VK_REWIND					= 412;
var VK_STOP						= 413;
var VK_PLAY						= 415;
var VK_FAST_FWD					= 417;
var VK_INFO						= 457;
var VK_BACK						= 461;
var VK_LGE_MAGIC_VOICE			= 1015;
	
	var KEY_VOLUME_PLUS = 999;
	var KEY_VOLUME_MINUS = 998;
}

if(uaJ=="spark"){
	var VK_PAUSE					= 66;
	var VK_PAGE_UP					= 7;
	var VK_PAGE_DOWN				= 8;
	var VK_RED						= 112;
	var VK_GREEN					= 113;
	var VK_YELLOW					= 405;
	var VK_BLUE						= 115;
	var VK_FAST_FWD					= 65;
	var VK_REWIND					= 70;
	var VK_STOP						= 10;
	var VK_PLAY						= 80;
	var VK_MUTE						= 78;
	var VK_INFO						= 116;
	var VK_BACK						= 117;
	var VK_LGE_MAGIC_VOICE			= 1015;

	var KEY_VOLUME_PLUS = 77;
	var KEY_VOLUME_MINUS = 76;
}

if(uaJ=="sharp"){
	VK_PAGE_UP					= 427;
	VK_PAGE_DOWN				= 428;
}
if(platform=="tizen"){
	VK_RED						= 403;
	VK_GREEN					= 404;
	VK_YELLOW					= 405;
	VK_BLUE						= 406;
	VK_PAGE_UP					= 427;
	VK_PAGE_DOWN				= 428;
	VK_BACK						= 0;
	VK_MUTE						= 449;
	VK_PAUSE					= 19;
	VK_REWIND					= 412;
	VK_STOP						= 413;
	VK_PLAY						= 415;
	VK_FAST_FWD					= 417;

}

var resolution_prefix=null,resolution_portal="",mag_dop_top="",stb; 

if(uaJ=="dune"){
	var VK_RED						= 193;
	var VK_GREEN					= 194;
	var VK_YELLOW					= 195;
	var VK_BLUE						= 196;
	var VK_FAST_FWD					= 205;
	var VK_REWIND					= 204;
	var VK_STOP						= 178;
	var VK_PAUSE					= 218;
	var VK_INFO						= 199;
	var VK_EXIT						= 18;
	
	var KEY_VOLUME_PLUS = 175;
	var KEY_VOLUME_MINUS = 174;
	if(typeof document.referrer !="undefined"){
		if(document.referrer.length>5) resolution_portal=document.referrer;
	}
}
if(uaJ=="mag"){
	var VK_RED						= 112;
	var VK_GREEN					= 113;
	var VK_YELLOW					= 114;
	var VK_BLUE						= 115;
	var VK_FAST_FWD					= 70;
	var VK_REWIND					= 66;
	var VK_STOP						= 83;
	var VK_PAUSE						= 82;
	var VK_MUTE						= 78;
	var VK_INFO						= 89;
	var VK_EXIT						= 27;
	
	var KEY_VOLUME_PLUS = 107;
	var KEY_VOLUME_MINUS = 109;
	
	try{
		stb = gSTB;
        if (window.innerWidth > 720){
            resolution_prefix = null;
        }else if (window.innerHeight < 576){
            resolution_prefix = 576;//480
        }else{
            resolution_prefix = 576;
        }
	//setTimeout("Main.inf('res="+resolution_prefix+"; iw="+window.innerWidth+"',3000);",10000);
	stb.EnableServiceButton(true);	
	stb.InitPlayer();
	if(typeof document.referrer !="undefined"){
		if(document.referrer.length>5) resolution_portal=document.referrer;
		else resolution_portal="file:///home/web/services.html";
	}
	var startM=0,mrout,prop={};
	var stbEvent = {
		      onEvent : function (event) {
		          if (event == 4) {
		        	  iptv_succed=true;
		        	  if(startM>0) {
		        		  stb.SetPosTime(startM);
		        		  startM=0;
		        	  }
		        	  else videoLoad("off",-1); 	  
		        	  prop.w=stb.GetVideoInfo().match(/pictureWidth:(.*?),/)[1];
		        	  prop.h=stb.GetVideoInfo().match(/pictureHeight:(.*?),/)[1];	
		        	 if(prop.w>0&&prop.h>0) Playerinf(prop.w+"x"+prop.h+" _FPProporcii_: "+Main.GL['xmode']);
		        	  return;
		          }
		          if (event == 7){
		        	//  		        	  
		        	//  	        	  
		        	//  Playerinf(prop.w+"x"+prop.h+" _FPProporcii_: "+Main.GL['xmode']);	       
		          }
		          if ((event == 1||event==5)&&vk_audioplayer&&$_("vk_audio").style.display=="block"&&handler!="player"&&!stopped){
		        	  clearTimeout(mrout);		stb.Stop();        	 stopped=true; 
		        	  mrout=setTimeout("keyHandler({'keycode':VK_FAST_FWD});",2000);
		        	  return;
		          }
		   
		          if(stopped||handler=="menu"||rek_url!=""||Main.GL["timeoutiptv"]>55) return;
		    	  //Main.popUp(event,2500);
		          if (event == 1||event==5) {
	        		if((!pstream||is_vod())&&(curTime>1||startM>0)) {
	        			if(totalTime-curTime<5) return;
	        			stb.Stop();
	        			stopped=true;
	        			showPlayer();
	        			videoLoad("on");
	        			clearTimeout(mrout);
	        			if(curTime>1)  startM=curTime; 	
	        			mrout=setTimeout(function(){	
		        			stb.Stop();
	        				loadDataSrc(playUrl,true,startM);	        					
	        			},3000);
	        			Playerinf("_FPSoedineniePrervano_!"+startM+"sec "+playUrl);
	        			
	        			return;
	        		}
	        		iptv_retry++;
	        		if(pstream&&iptv_succed){
	        			stopped=true;
	        			setTimeout("stb.Stop();videoLoad('on');loadDataSrc(playUrl,true);",1500);
	        			Playerinf("_FPOshibka_! _FPPodkluchenie_ "+iptv_retry+"...");
	        			return;
	        		}
	        		if(iptv_retry>4) {
	        			setTimeout("if(!stopped) stopMedia();",1500);
	        		}
	        		else{
	        			if(!plmini_on) {
	        				t=" _FPpodklucheniya_";			
	        				lifeN=0;
	        				lifeSec=-1;
	        				stb.Stop();
	        				showPlayer();
	        				videoLoad("on");
	        				stopped=true;
	        				setTimeout("stb.Stop();loadDataSrc(playUrl,true,startM);",1000);
	        				Playerinf("_FPOshibka_"+t+"! _FPPodkluchenie_  "+(iptv_retry+1)+"...");
	        			}
	        		}
		          }
		      },
		      event : 0
		  };
	window.moveTo(0, 0);
	stb.SetVolume(xVol);
	}
	catch(e){}
}
if(document.location.href.indexOf("idemag")>0) {uaJ="mag"; resolution_prefix=576;}
if(document.location.href.indexOf("idemag720")>0) {uaJ="mag"; resolution_prefix=null;}
if(typeof _lang=="undefined") var _lang={};
_lang["ru"]={
		"_name":"Русский",
		"Beginner":"Начало",
		"_powered":"",
		"Transparency in the interface":"Прозрачности в интерфейсе",
		"Sign in to sync browser data across devices":"Войдите, чтобы синхронизировать данные браузера на разных устройствах",
		"Enter search query or site URL, playlist XML / M3U":"Введите поисковый запрос или URL-адрес сайта, плейлиста XML / M3U",	
		"My account":"Мой аккаунт",
		"Edit in Search engines":"Редактировать в Поисковые системы",
		"Profile":"Профиль",
		"enter":"войти",
		"Set name":"Задать имя",
		"Display time":"Показывать часы",
		"mysets":"моих настроек",
		"Add stripes":"Добавить полосы",
		"Zakladki":"Закладки",
		"zakladki":"закладки",
		"Vneshnie":"Внешние",
		"Vnutr":"Внутренние",
		"Istoriya":"История",
		"poiskov":"поисков",
		"Raznoe":"Разное",
		"Seriali":"Сериалы",
		"Filmi":"Фильмы",
		"Tema":"Тема",
		"History":"История",
		"Adjust weather":"Настроить погоду",
		"Server not response":"Сервер не отвечает",
		"Open closed tab":"Открыть закрытую вкладку",
		"Animate snow":"Анимация снега",
		"Zakladki":"Закладки",
		"Your country":"Страна использ. прилож.",
		"Oneaudiotrack":"Одна звуковая дорожка",
		"OpredelenieDns":"Определение ДНС",
		"RegistraciyaVseti":"Регистрация в сети",
		"SchitivanieNastroek":"Считывание настроек",
		"Inicializaciya":"Инициализация",
		"Zoom":"Масштаб",
		"Copied denied by author playlist":"Автор плейлиста запретил копирование",
		"Timeout":"Таймаут",
		"pleera":"плеера",
		"Zagruzka":"Загрузка",
		"Interface":"интерфейса",
		"menu":"меню",
		"Cancel":"Отмена",
		"Size data":"Размер данных",
		"data from server":"данных с сервера",
		"Error download data, load local settings":"Ошибка получения данных, загружены локальные настройки",
		"Menu":"Меню",
		"Store data":"Хранить данные",
		"Save and":"Сохранить и",
		"Saving data to the server every 5 minutes or by pressing the Menu button Save and":"Сохранение данных на сервер происходит каждые 5 минут или по нажатию кнопки Меню Сохранить и",
		"On Server":"На сервере",
		"Local":"Локально",
		"ChtenieNastroekPoiska":"Чтение настроек поиска",
		"Vozobnovlenie":"Возобновление",
		"Soobshestvo":"Сообщество",
		"Go to settings":"Перейти к настройкам",
		"Add search engine":"Добавить поисковик",
		"Vash":"Ваш",
		"macAdres":"мак-адрес",
		"404NotFound":"Ошибка 404. Такого файла не существует",
		"HotiteIskatVdrugihMestah":"Хотите искать это других местах",
		"Vospolzuites":"Воспользуйтесь",
		"NaitiVglobPoiske":"Найти в поисковых системах",
		"GlobPoisk":"Глобальный поиск",
		"DobroPozhalovat":"Новая вкладка",
		"Frequently Visited Sites":"Часто посещаемые сайты",
		"ViberiteChtoIskat":"Выберите что искать",
		"ViberiteEpg":"Выберите нужный ЕПГ для канала",
		"Stranica":"Страница",
		"ZdesPusto":"Здесь пусто",
		"PoiskPrervan":"Поиск прерван",
		"UdalenaGrupa":"Была удалена начальная группа",
		"StartovoeMenu":"Стартовое меню",
		"Sync":"Синхронизация",
		"Export":"Экспорт",
		"SaveSetServ":"Сохранить настройки на сервере",
		"Import":"Импорт",
		"nastrdruga":"настроек",
		"VvLogDr":"Введите логин пользователя от сайта",
		"PolNastrDr":"Получить настройки пользователя",
		"Are you sure":"Вы уверены",
		"Delete":"Удалить",
		"EtoMozhUd":"Это может удалить текущие настройки виджета",
		"Steret":"Стереть",
		"NastroikiPrilozheniya":"Настройки приложения",
		"NastrStartMenu":"Настройки начальной страницы",
		"NastrGlPoisk":"Поисковая система",
		"DobavlenoV":"Добавлено в",
		"DlVklPer":"Для включения перейдите в Настройки / Настройки поиска /",
		"ZaklUzheEst":"Такая закладка уже есть",
		"vstm":"в стартовом меню",
		"UdMsNsM":"Удалить из стартового меню можно в <br>Настройки / Настройки Стартового меню",
		"Udalit":"Удалить",
		"Clear":"Очистить",
		"Vstavit":"Вставить",
		"Kopirovat":"Копировать",
		"Ssilka":"Ссылка",
		"Search":"Поиск",
		"NazhmVpravo":"Нажмите вправо",
		"chud":"чтобы удалить",
		"Vkl":"Включено",
		"Otkl":"Отключено",
		"Vkl.":"Вкл.",
		"Otkl.":"Откл.",
		"Button":"Кнопка",
		"PeremV":"Переместить в",
		"IstOchishena":"История очищена",
		"PrRabStogoMesta":"Продолжать работу с того же места",
		"Nastroiki":"Настройки",
		"ChPoyas":"Часовой пояс",
		"Time offset":"Смещение времени",
		"Perekl":"Перекл.",
		"KachVideo":"Качество видео",
		"KolStrok":"Количество строк",
		"Videopleer":"Видеоплеер",
		"Hide":"Скрыть",
		"pleer":"плеер",
		"Sortirovka":"Сортировка",
		"Rezhim":"Режим",
		"NachGrupa":"Начальная группа",
		"RodKontr":"Родительский контроль",
		"FonRisunok":"Фоновый рисунок",
		"Donate to browser development in Profile":"Поддержите разработку браузера в Профиле",
		"Mac address":"Мак адрес",
		"YarkFon":"Яркость фона (Произв.)",
		"CvetText":"Цвет текста",
		"VkKod":"Вконтакте код",
		"MoiUvedoml":"Мои уведомления",
		"PolnSbrosNastr":"Полный сброс настроек",
		"Yazik":"Язык",
		"PereklM":"Переключение между",
		"DelMuvT":"Делайте меньше для увеличения текста",
		"TvpPu":"Тип видео плеера по умолчанию",
		"TipPu":"Тип плеера IPTV по умолчанию",
		"Sort":"Сортировать",
		"Enabling can slow opening iptv lists":"Включение может замедлить открытие списков iptv",
		"KartVKart":"Картинка в картинке<br>Автоматический предпросмотр видео в маленьком окошке (при отключенной опции PIP для выбранного видео включить можно кнопкой плей на пульте)",
		"vospr":"воспроизведения",
		"prilozheniya":"приложения",
		"RemoteInfo":"RemoteFork это вспомогательная программа для <br>— запуск с  некоторых  ресурсов (торренты, moonwalk)<br>— загрузка плейлистов с компьютера во внешние закладки без регистрации на сайте<br>— доступ к плейлистам,файлам компьютера с ForkPlayer<br>— плагины, работа сайтов требующих ремотефорка, торрент трекеры<br>Для включения необходимо скачать и запустить программу Remote Forkplayer на компьютере или андроиде подключенному к тому же роутеру что и ТВ<br>Ссылка на скачивание",
		"PrivVk":"Привязка своего аккаунта Вконтакте",
		"Font":"Шрифт",
		"polzovatelya":"пользователя",
		"SsilkaVkKod":"Ссылка где можно получить код привязки",
		"VashUvNp":"Ваши уведомления, например пароль от сайта",
		"ZsIsN":"Загрузка на сервер или скачивание всех настроек виджета",
		"zaklIist":"закладок и истории",
		"VvKodPr":"Введите код привязки ВК",
		"Auto":"Авто",
		"Tolko":"Только",
		"DlyaVsV":"Для всех видео",
		"BistrPoisk":"Быстрый поиск",
		"Parol":"Пароль",
		"parol":"пароль",
		"to":"до",
		"mo":"мес",
		"DlDostVv":"Для доступа введите",
		"DeistDoV":"действует до выхода в стартовое меню<br>Или нажмите Назад для отмены",
		"poumolch":"по умолчанию",
		"Adult content":"Взрослый контент",
		"Third-party content":"Сторонний контент",
		"SmIotk":"Сменить или отключить",
		"moV":"можно в",
		"My bookmarks and history":"Мои закладки и история",
		"RazblVkl":"Разблокировать вкладку",
		"EtaVklBzabl":"Эта вкладка была заблокирована",
		"DlRvIn":"Для разблокировки выделите ее и нажмите",
		"VvedNov":"Введите новый",
		"DlUdVved":"Для удаления введите",
		"ZablVkl":"Заблокировать вкладку",
		"UstSart":"Установить стартовой",
		"UdIzSt":"Удалить из стартовой",
		"ustanovit":"установить",
		"Media":"Медиа",
		"Vstroenniy":"Встроенный",
		"OtmNeProsm":"Отметить непросмотренным",
		"OtmProsm":"Отметить просмотренным",
		"DobavVglob":"Добавить в поисковые системы",
		"Peredvinut":"Передвинуть",
		"VijtiV":"Выйти в",
		"EXIT":"ВЫХОД",
		"listSservera":"лист с сервера",
		"DobavitV":"Добавить в",
		"Use in search":"Использовать в поиске",
		"OchistitIstoriyu":"Очистить историю",
		"ObnovitStranicy":"Обновить страницу",
		"izZakladok":"из закладок",
		"PeremV":"Переместить в",
		"Clear cache":"Очистить кеш",
		"OshibkaSohrDannih":"Ошибка сохранения данных",
		"OshibkaChDannih":"Ошибка чтения данных",
		"ustanolen":"установлен",
		"VineSmP":"Вы не сменили пароль 0000!<br><i>Рекомендуем сменить пароль Родительского контроля для защиты от детей",
		"ParolDeistDk":"Пароль действует до выхода в стартовое меню! Не забудьте выйти в стартовое меню по окончанию",
		"nePodhodit":"не подходит",
		"PrilUstSh":"Приложения устанавливаются в смартхаб",
		"IzvFailovNo":"Извините, файлов не обнаружено",
		"sIst":"с источника",
		"PerPoAdr":"Перейти по адресу",
		"OshibkaParsPl":"Ошибка парсинга страницы",
		"OshibkaObrabotki":"Ошибка обработки",
		"Informaciya":"Информация",
		"Click now right to go to the category selection":"Нажмите сейчас вправо для перехода к выбору категории",
		"DlyaPerNsp":"Для перехода на следующую страницу нажмите кнопку вправо",
		"infodns":"Используйте RemoteFork<br>(в настройках, необходим компьютер или андроид) для более быстрой навигации по этому сайту",
		"January":"Января",
		"February":"Февраля",
		"March":"Марта",
		"April":"Апреля",
		"May":"Мая",
		"June":"Июня",
		"Jule":"Июля",
		"August":"Августа",
		"September":"Сентября",
		"October":"Октября",
		"November":"Ноября",
		"December":"Декабря",
		"Monday":"Пн",
		"Tuesday":"Вт",
		"Wednesday":"Ср",
		"Thursday":"Чт",
		"Friday":"Пт",
		"Saturday":"Сб",
		"Sunday":"Вс",
		"Md":"Пн",
		"Tu":"Вт",
		"Wd":"Ср",
		"Th":"Чт",
		"Fr":"Пт",
		"St":"Сб",
		"Sn":"Вс",
		"Subtitles":"Субтитры",
		"Oshibka":"Ошибка",
		"polVr":"получения времени",
		"UspIdPolz":"Успешно!<br>ID пользователя",
		"NeobhUstIzap":"Необходимо установить и запустить на компьютере программу",
		"SbrositNastr":"Сбросить настройки",
		"VsaeZaklUd":"Все закладки, история, настройки будут удалены",
		"PrevLimOzh":"Превышен лимит ожидания",
		"Favorites":"Избранное",
		"opredDns":"определения ДНС",
		"Configuring search":"Настройка поиска",
		"Configuring start menu":"Настройка старт. меню",
		"Top queries":"Топ запросов",
		"Enter search query or URL":"Введите поисковый запрос или URL",
		"VvediteText":"Введите текст",
		"PustayaSsilka":"Пуcтая ссылка",
		"Obrabotka":"Обработка",
		"Recover my account data":"Создать или войти в аккаунт",
		"NetOtvetaUbedRemote":"Нет ответа! Убедитесь что включен RemoteFork",
		"PovtorPop":"Повторная попытка",
		"ProvSostRem":"Проверьте состояние RemoteForkplayer на компьютере",
		"polSsilki":"получения ссылки",
		"EtoStList":"Это стартовый плейлист",
		"NeskEl":"Несколько элементов",
		"Add all links":"Добавить все ссылки",
		"Add a search engine":"Добавить поисковую систему",
		"stMenuSkr":"стартового меню  скрыто<br>Включить их можно в Настройках / Настройка старт. меню",
		"VvedAdrPl":"Введите адрес",
		"SudaMozhVv":"Введите адрес плейлиста M3U, XML",
		"Vkontakte":"Вконтакте",
		"VashaStrVk":"Ваша страница вконтакте",
		"PrivVk":"Привязать ВК",
		"KodPolZd":"Код получать здесь",
		"FailKnR":"Файлы вашего компьютера. (Необходимо запустить RemoteForkplayer на компьютере и включить",
		"PamyatTv":"Память ТВ",
		"VverhVniz":"Вверх / Вниз",
		"Save":"Сохранить",
		"Your search engines":"Ваши поисковые системы",
		"VPLEER":"В ПЛЕЕР",
		"Vnutr":"Внутр",
		"Vnesh":"Внешн",
		"StartMenu":"Старт меню",
		"SleduushayaStr":"Следующая стр",
		"Ostanovleno":"Остановлено",
		"Iskat":"Искать",
		"Podkluchenie":"Соединение",
		"SoedineniePrervano":"Соединение прервано",
		"Preferred server":"Предпочитаемый сервер",
		"soedineniya":"соединения",
		"podklucheniya":"подключения",
		"SbrosVipolnenPerezpusk":"Сброс настроек приложения выполнен!<br>Перезапуск виджета",
		"Prodolzhit":"Продолжить",
		"Otmena":"Отмена",
		"Live search":"Живой поиск",
		"Screensaver":"Заставка",
		"Confirm action":"Подтвердите действие",
		"To cancel the search, press again":"Для отмены поиска нажмите еще раз",
		"VseRavnoProdolzhit":"Все равно продолжить",
		"parsingaVideossilki":"парсинга видеоссылки",
		"NevernayaSsilka":"Неверная ссылка",
		"Proporcii":"Пропорции",
		"OpciiEkrana":"Опции экрана",
		"OchishPamyati":"Очищ. памяти",
		"min":"мин",
		"Kachestvo":"Качество",
		"Nedostupno":"Недоступно",
		"New inset":"Новая вкладка",
		"New private inset":"Новая приватная вкладка",
		"SeichasNedostupno":"Сейчас недоступно",
		"Shirina":"Ширина",
		"Visota":"Высота",
		"Buffer":"Буффер",
		"Mb":"Мб",
		"ZvukDorozhka":"Звук. дорожка",
		"Ekran":"Экран",
		"Gromkost":"Громкость",
		"Tip":"Тип",
		"Date":"Дата",
		"Album":"Альбом",
		"Original":"Оригинал",
		"Rastyanut":"Растянуть",
		"Ruchnoi":"Ручной",
		"VozobnovitNa":"Возобновить",
		"Posledovatelno":"Последовательно",
		"Povtoryat":"Повторять",
		"odin":"один",
		"vse":"все",
		"in":"в",
		"DostupRazreshen":"Доступ разрешен",
		"REKLAMA":"РЕКЛАМА",
		"PereadresaciyaNaFail":"Переадресация на файл",
		"Vneshniy":"Внешний",
		"NpTVprog":"Не подходит ТВ программа",
		"VoVremProsNazh":"Во время просмотра IPTV канала нажмите",
		"VmEmVp":"В Меню -> ЕПГ код можно выбрать подходящую",
		"dVp":"для выбора подходящей",
		"VmVpostBiCe":"Вместо видео постоянно белый или черный экран?<br><i>Попробуйте другой тип",
		"HotChtVfon":"Хотите чтобы видео играло в фоне? Нажмите",
		"vVrPrVid":"во время проигрывания видео",
		"Close tab":"Закрыть вкладку",
		"KnInfoPerRezh":"Кнопка инфо на пульте переключает режим отображения информации при просмотре видео",
		"Video":"Видео",
		"video":"видео",
		"nePodderzhivaetsya":"не поддерживается",
		"DrugZvDorNet":"Других звуковых дорожек нет",
		"PustayaIliUdalSsilkaVK":"Пустая или удаленая ссылка ВК",
		"Podtverdit":"Подтвердить",
		"OzhidaiteNeskSec":"Ожидайте несколько секунд",
		"NazhmExitEsheRazDlyaVihoda":"Нажмите EXIT еще раз для выхода",
		"ViNeSmeniliPassRodKontrRekomendSm":"Вы не сменили пароль 0000!<br><i>Рекомендуем сменить пароль Родительского контроля для защиты от детей</i>",
		"ParolDeistDk":"Пароль действует до выхода в стартовое меню! Не забудьте выйти в стартовое меню по окончанию",
		"PoiskAudio":"Поиск аудиозаписей",
		"Source code":"Исходный код",
		"PoiskVideo":"Поиск видеозаписей",
		"PoiskFoto":"Поиск фото (дост. без авторизации)",
		"MoiAudio":"Мои аудиозаписи",
		"MoiVideo":"Мои видеозаписи",
		"Recomend":"Рекомендации",
		"Popular":"Популярное",
		"Druzya":"Друзья",
		"Gruppi":"Группы",
		"SetFon":"Установить как фон",
		"Audio":"Аудиозаписи",
		"PoiskPeople":"Поиск людей",
		"Authorization":"Авторизация",
		"My":"Мои",
		"OshibkaAvtorizacii":"Ошибка авторизации",
		"VashiDruzya":"Ваши друзья",
		"VashiGruppi":"Ваши Группы",
		"Uchastnikov":"Участников",
		"byLogin":" по логину и паролю",
		"byCode":" по коду",
		"IdetUstanovkaVidgeta":"Идет установка виджета",
		"Ustanovka":"Установка",
		"vidgeta":"виджета",
		"Razmer":"Размер",
		"GB":"ГБ",
		"MB":"МБ",
		"KB":"КБ",
		"Bait":"Байт",
		"Vidget":"Виджет",
		"Manually":"Вручную",
		"Enter":"Введите",
		"OpenWidget":"Открыть виджет",
		"Open":"Открыть",
		"InstallWidgetInSmartHub":"Если вы уверены, что это виджет для самсунг смарт тв, то нажмите ентер для установки",
		"recomOpenFromSmartHub":"необходимо запускать с смартхаба",
		"ForkPlayerByClosed":"ForkPlayer будет закрыт<br>Возможна работа не на весь экран, для полноценной работы",
		"NoDevices":"Нет подключенных",
		"Open":"Открыть",
		"Sorting":"Сортировка",
		"Archive":"Архив",
		"Higher":"Самый верх",
		"Top":"Верх",
		"Bottom":"Низ",
		"Lower":"Самый низ",
		"TVmemory":"Внутренняя память",
		"uzheEstVustanovlennih":"уже есть в установленных",
		"uspeshnoUstanovlen":"успешно установлен",
		"VnimanieSvobMesto":"Внимание! Убедитесь что в архиве находится именно виджет для самсунг смарт тв и достаточно свободного места",
		"ViklIvklTVchtobiUv":"Выключите и включите ТВ чтоб увидеть",
		"OshibkaUstanovki":"Ошибка установки",
		"vSmHubVidgNaidDop":"в смартхаб!</b><br>Виджет вы найдете в приложениях в смартхабе, или в Дополнительные приложения (Серия F)",
		"PustayaPapka":"Пустая папка",
		"BlueKnProporcii":"<i>Изменение пропорций видео</i><br><span style='background-color:red;font-size:10px;'>&nbsp;&nbsp;&nbsp;</span> Синяя кнопка во время проигрывания видео",
		"Zakrit":"Закрыть",
		"NachatZanovo":"Начать заново",
		"ZagruzhatListiMozhoS":"Загружать сюда листы с компьютера можно с помощью",
		"Summa":"Сумма",
		"Valuta":"Валюта",
		"PlatSistema":"Платежная система",
		"NaprimerVchera":"Например, вчера в",
		"VvDatuPlatezha":"Введите дату и время платежа",
		"ThanksForYou":"Спасибо за поддержку проекта",
		"Ozhidanie":"Ожидание",
		"Prinyato":"Обработка",
		"Enter URL or search on":"Введите URL или выполните поиск по",
		"Bookmark toolbar":"Панель закладок",
		"NeobhodimRemoteFork":"Для выполнения этой операции необходимо запустить RemoteFork на компьютере или андроиде<br>Подробнее на forkplayer.tv",
		"Translate":"Перевести страницу на ",
		"Yazik":"Язык",
		"OchistIst":"Очистить поле / историю",
		"VVOD":"ВВОД",
		"BistrijPoskVverh":"Быстр. поиск: Вверх",
		"Vniz":"Вниз",
		"Vibrat":"Выбрать",
		"Documenti":"Документы",
		"Photo":"Фотографии",
		"fromPage":"со страницы",
		"fromWall":"со стены",
		"photo":"фото",
		"Exit":"Выйти",
		"SavedPhoto":"Сохраненные фотографии",
		"Slideshow":"Слайдшоу",
		"sec":"сек",
		"Category":"КАТЕГОРИЯ",
		"Categorys":"Категории",
		"ForResetAppPressButton":"Для сброса настроек, нажмите сейчас кнопку",
		"ALL":"ВСЕ",
		"OpenFromProxy":"Запуск через прокси",
		"PredpDor":"Предп. дорожка",
		"InFullScreen":"На весь экран",
		"Iread":"Я прочитал(а)",
		"NotShow":"Больше не показывать",
		"AudioMini":"Аудио мини",
		"OffMiniPlayer":"Здесь можно отключить использование специального мини плеера для проигрывания mp3 файлов",
		"ConnectToServer":"Соединение с сервером",
		"NewDNS":"Доступен новый ДНС",
		"From":"Отправитель",
		"AutoSync":"Автосинхронизация",
		"Mark":"Отметить",
		"several":"несколько",
		"existOverwrite":"существует! Перезаписать?",
		"OverwriteAll":"Перезаписать все",
		"SkipAll":"Пропустить все",
		"Deselect":"Отменить выделение",
		"Queue":"В очереди",
		"DeleteFromStartMenu":"Удалить из стартового меню",
		"Edit":"Редактировать",
		"Rename":"Переименовать",
		"Interface Setup":"Настройка интерфейса",
		"ChangeURLicon":"Сменить адрес иконки",
		"EnterURLicon":"Введите адрес иконки",
		"Icon":"Иконка",
		"SetIconFor":"Установить иконкой для",
		"EnterTitle":"Введите название",
		"SelectIcon":"Выбрать иконку",
		"Timeout connection to stream IPTV":"Таймаут подключения к IPTV",
		"SetDefaultStartMenu":"Сбросить настройки старт. меню",
		"PreviousFileWillBeOverwritten":"Предыдущий архив настроек будет перезаписан",
		"PressStopToCancel":"Нажмите Стоп для отмены",
		"Show rating":"Рейтинг ссылок",
		"Count":"Количество",
		"Percent":"Проценты",
		"Server":"Сервер",
		"or Add search engine in settings":"или Добавьте поисковую систему в настройках",
		"Show ratings and views of resources and playlists":"Показывать рейтинг и количество просмотров ресурсов и плейлистов",
		"WhileCopyingFilesCannotViewVideoAndAudio":"Во время копирования файлов нельзя смотреть видео и аудио",
		"NeedToOpenAndCloseTheVideoPlayerThenRepeatCopying":"Нужно открыть и закрыть это видео в плеере, потом повторить копирование"
};
function totranslit(text, engToRus) {
	var	rus = "щ   ш  ч  ц  ю  я  ё  ж  ъ  ы  э  а б в г д е з и й к л м н о п р с т у ф х ь".split(/ +/g),
		eng = "shh sh ch cz yu ya yo zh `` y' e` a b v g d e z i j k l m n o p r s t u f x `".split(/ +/g);	
	var x;
		for(x = 0; x < rus.length; x++) {
			text = text.split(engToRus ? eng[x] : rus[x]).join(engToRus ? rus[x] : eng[x]);
			text = text.split(engToRus ? eng[x].toUpperCase() : rus[x].toUpperCase()).join(engToRus ? rus[x].toUpperCase() : eng[x].toUpperCase());	
		}
		return text;	
}

if (typeof JSON !== "object") {
    JSON = {};
}


if (typeof Object.create === 'undefined') {
    Object.create = function (o) { 
        function F() {} 
        F.prototype = o; 
        return new F(); 
    };
}
if (!Object.keys) {
	  Object.keys = (function() {
	    'use strict';
	    var hasOwnProperty = Object.prototype.hasOwnProperty,
	        hasDontEnumBug = !({ toString: null }).propertyIsEnumerable('toString'),
	        dontEnums = [
	          'toString',
	          'toLocaleString',
	          'valueOf',
	          'hasOwnProperty',
	          'isPrototypeOf',
	          'propertyIsEnumerable',
	          'constructor'
	        ],
	        dontEnumsLength = dontEnums.length;

	    return function(obj) {
	      if (typeof obj !== 'object' && (typeof obj !== 'function' || obj === null)) {
	        throw new TypeError('Object.keys called on non-object');
	      }

	      var result = [], prop, i;

	      for (prop in obj) {
	        if (hasOwnProperty.call(obj, prop)) {
	          result.push(prop);
	        }
	      }

	      if (hasDontEnumBug) {
	        for (i = 0; i < dontEnumsLength; i++) {
	          if (hasOwnProperty.call(obj, dontEnums[i])) {
	            result.push(dontEnums[i]);
	          }
	        }
	      }
	      return result;
	    };
	  }());
	}
function mh(s,i){
	if(handler=="menu"){
		if(getSelect()!=-s||omni_hor!=i){
			setSelect(-4);omniSel(i);linkOver();
		}
	}
}
var init_style=0,inited=0;
function faddStyle(styles) {
	var head  = document.getElementsByTagName('head')[0];	
    if(!init_style&&head){
    	var css = document.createElement('style');
	    css.type = 'text/css';	 
	    if (css.styleSheet)
	        css.styleSheet.cssText = styles;
	    else css.appendChild(document.createTextNode(styles)); 
	    head.appendChild(css);
	    init_style=1;
    }
}		
function init_styles(){
	faddStyle('#main{width:100%;height:100%;position:absolute;overflow:hidden;left:0px;top:0px;font-size:28px;cursor: default;} #QualCh{display: none; background-color: rgb(50, 60, 66); position: absolute; padding: 6px 2px; margin: 0px; left: 35%; top: 20%; border: 1px solid gray; width: 30%; height: auto; z-index: 2; overflow: hidden; font-size: 32px; border-radius: 7px;}'+
		'#pr{width:100%;height:100%;} .cbutton{margin:0px 3px;padding:2px 3px;}'+
		'#vk{position:absolute;top:0px;left:137px;height:95%;text-align:center;vertical-align:middle;z-index:3;}'+
		'#popUp{display: none; position: absolute; top: 84%; left: 75%; text-align: left; width: 23%; overflow: hidden; font-size: 16px; color: rgb(118, 118, 118); background-color: rgb(252, 252, 254); padding: 6px; border-radius: 6px; border: 1px solid rgb(118, 118, 118); z-index: 3;}'+
		'#player{display: none; position: absolute; margin: 0px; width: 100%; height: 100%; left: 0px; top: 0px; padding: 0px; font-size: 26px; overflow: hidden;}'+
		'body{overflow: hidden; font-family: Georgia, Arial; font-size: 26px; color: rgb(238, 238, 238); margin: 0px; padding: 0px; width: 100%; height: 100%;}'+
		'.jwplayer{top: 0px; 	left:0px; 	position: absolute !important; z-index: 0 !important;} .video { position: absolute; padding-bottom: 56.25%; height: 0; overflow: hidden; }  .video iframe,   .video object,   .video embed {  position: absolute;  top: 0;  left: 0;  width: 100%;  height: 100%;}');

}
init_styles();
function initdiv(){
	try{
	if(inited) return;
	init_styles();
	if($_("MenuCh")!=null) $("#MenuCh").remove();
	$_inner("pr",''+
		'<div id="panel" style="width:100%;border-bottom:1px solid gray;background-color: #495255;">'+
		  '<div id="top" style="color:rgb(238, 238, 238);width:100%; height: 34px;">'+
		  	'<div id="widgets" style="max-width: 310px; width:33%;height:100%;overflow:hidden;float:right;margin-right: '+css_w(5)+'px;">'+
				'<span id="widget_date" style="width: 62%;float: left;padding-top:2px;"></span>'+
				'<div id="widget_time" style="width: 35%;float:right;" title="Назад" onclick="tmf();"></div> '+
			'</div> '+			
			'<div id="remote" style="padding-top: 3px;float:right;" title="Состояние вспомогательной компьютерной программмы Remote ForkPlayer"><img align="left" id="remotesrc" alt="R" title="Нажмите чтобы обновить состояние RemoteFork" height="24" width="24" src="'+_img("_ST_1px.png")+'" /><img align=left id="acesrc" width="24" height="24" src="'+_img("_ST_1px.png")+'" style="display:none;" /></div>'+
			'<div id="weather" style="padding-top: 1px;width:81px;height: 29px; overflow: hidden; display: block;float:right;"></div>'+
			'<div id="inset" style="width:auto;position: inherit;height:100%;overflow:hidden;float: none;padding: 0px 0px 0px 5px;margin: 0px;text-align:left;font-size:85%;white-space: nowrap;"></div>'+
			'<div id="textinfo" style="position: absolute; left: 23px; top: 0px; z-index: 0; background-color: black;"></div>'+
		  '</div>'+
		  '<div id="top2" style="margin: 0px;padding: 4px 10px 0px 10px;"></div>  '+
		  '<div id="sidebar" style="height:25px; width:100%; display:none; overflow:hidden;padding:5px 3px 0px 3px; font-size:16px;"></div>'+
		'</div>'+
		'<iframe id="site" style="background:none;z-index:0;background-color:transparent;position:absolute;top:75px;left:0px;height:100%;width:100%;margin:0px; padding:0px; overflow:hidden;border:none;" allow="encrypted-media;" sandbox="allow-scripts allow-same-origin" frameborder="0" '+
		'src=\'\'></iframe>'+		
		'<div id="MenuCh" style="position:absolute;z-index:1;display:none;padding:3px 7px 3px 7px;left:290px;border:1px solid gray;width:340px;height:auto;overflow:hidden;font-size:27px;border-radius:6px;background-color:#323c42;"></div>  '+
		'<div id="btdiv" style="position:absolute;top:96%;float:right;width:30%;height:30px;overflow:hidden;display:none;"></div>'+
		'<div id="quick_but" style="top: 82px; left: 1000px; display: none; padding: 2px; z-index: 1; color: black; background-color: rgb(250, 250, 250); font-size: 25px; position: absolute;"></div>'+
		'<div id="but_nav" style="width: 10px; height: 581px; top: 87px; left: 4px; padding: 2px; border-radius: 2px; display: none; position: absolute;"></div>'+
		'<div id="vk_play_button" onclick="keyHandler({keycode:VK_PLAY});" style="width: 30px; height: 35px; top: 95.5%; left: 95%; display: none; position: absolute; background-position: 0px -3px; background-image: url('+_img("_ST_audio_controls.png")+');"></div>'+
		'<div id="playermini" style="width: 420px; height: 267px; top: 453px; left: 860px; display: none; position: absolute; background-color: black;"></div>');

	
	var obh='<div id="kbuts">';
	for(var i=0;i<omniBut.length;i++){
		if(i==5)  obh+='<div style="float:right;">';
		else dpp='';
		if(gV(omniBut[i],"quick")!="") var cl="<span id='bt"+i+"' style='border-radius:2px;position: absolute;padding: 4px; margin: "+css_wh(17)+"px;background: "+omniBut[i]["quick"]+";'></span>";
		else cl="";
		if(omniBut[i]["id"]=="top2text") {
			obh2='<div id="'+omniBut[i]["id"]+'" onclick="'+omniBut[i]["onclick"]+'" onmouseout="this.style.backgroundColor=\'#787d7e\';" onmousemove="this.style.backgroundColor=\'#888d8e\';" style="background-color:#787d7e;float:none;border-radius: 6px;border:2px solid transparent;padding:2px 0 0 6px;margin: 2px 5px 0px 0px;white-space: nowrap;overflow:hidden;"><div id="navigate" style="overflow: hidden;height:100%;margin-top:0px;margin-right: '+css_w(35)+'px;"></div></div>';

		}
		else obh+='<div id="'+omniBut[i]["id"]+'" onclick="'+omniBut[i]["onclick"]+'" onmousemove="mh(-4,'+i+');" style="'+(i==5?'margin-left:-'+css_w(37)+'px;':'')+'border:2px solid transparent;float:left;height: '+css_w(28)+'px;border-radius: 50%;">'+cl+'<img id="'+(i==3?'page_load':'img'+omniBut[i]["id"])+'" style="padding:'+css_wh(4)+'px;width:'+css_w(20)+'px;height:'+css_wh(20)+'px;" src="'+_img(omniBut[i]["img"])+'" /></div>';
		if(i==6)  obh+='</div>';
	}
	obh+=obh2+'</div>';
	obh+='';
	$_inner("top2",obh);
	$_("pr").onmousemove=function(){screensavertimer=-1;};
	var bd=document.getElementsByTagName('body')[0];
	if(uaJ=="mag") bd.style.margin="10px 15px";	
	bd.insertAdjacentHTML("beforeend", '<div id="statbar2" style="bottom: 0px; height: 20px; left: 0px; display: none; overflow: hidden; width: 100%; z-index: 1; font-size: 16px; position: absolute; white-space: nowrap; zoom: 100%;"></div></div><div id="ext" style="background: none; height: 640px; top: 43px; left: 0px; overflow: hidden; width: 100%; display: none; position: absolute;"></div><div id="scrsaver" onmousemove="screensavertimer=-1;screensaver_mod(0);" style="background: black; height: 0px; top: 0px; left: 0px; z-index: -1; width: 0px; display: none; position: absolute;"></div><div id="subtitle" style="width: 1200px; top: 545px; font-size: 40px; left: 40px; position: absolute; display: none; text-align: center; font-weight: bold; text-shadow: black -1px 0px, black 0px 1px, black 1px 0px, black 0px -1px;"></div><div id="bcg1" style="width: 100%; height: 63%; z-index: -1; top: 0px; left: 0px; display: none; position: absolute; background-repeat: repeat-y;"></div><div id="bcg2" style="width: 860px; height: 100%; z-index: -1; position: absolute; top: 0%; left: 0px; display: none;"></div><div id="whitestripes1" style="width: 100%; height: 0px; background-color: black; z-index: 0; top: 0px; left: 0px; display: none; position: absolute;"></div><div id="whitestripes2" style="width: 100%; height: 0px; background-color: black; z-index: 0; top: 0px; left: 0px; display: none; position: absolute;"></div>');
	
	var meta = document.createElement('meta');
	meta.name = "referrer";
	meta.content = "never";
	document.getElementsByTagName('head')[0].appendChild(meta);    	
    
	if(uaJ=="mag") $_("widget_time").style.fontWeight="normal";
	
	$_("player").insertAdjacentHTML("beforebegin", '<video id="video" style="width: 100%; height: 100%; background-color: black; z-index: 0; top: 0px; left: 0px; display: none; margin: 0px; padding: 0px; position: fixed;"></video>'+
			'<div id="jw" style="width: 100%; height: 100%; background-color: black; z-index: 0; top: 0px; left: 0px; display: none; margin: 0px; padding: 0px; position: absolute;"></div>'+
			'<div id="other" style="width: 100%; height: 100%; top: 0px; left: 0px; display: none; position: absolute;"></div>');
	

	$_inner("player",'<div id="prekinfo" style="float:left;padding:'+css_w(43)+'px 10px;display:none; color: #c5bfbf;	text-shadow: 		-0   -1px 0   #000000,		 0   -1px 0   #000000,		-0    1px 0   #000000,		 0    1px 0   #000000,		-1px -0   0   #000000,		 1px -0   0   #000000,		-1px  0   0   #000000,		 1px  0   0   #000000,		-1px -1px 0   #000000,		 1px -1px 0   #000000,		-1px  1px 0   #000000,		 1px  1px 0   #000000,		-1px -1px 0   #000000,		 1px -1px 0   #000000,		-1px  1px 0   #000000,		 1px  1px 0   #000000;"><b>PRE VIDEO INFORMATION</b><div id="rek_button1" onmousemove="rek_sel=0;rekBox();" onclick="rek_sel=0;keyHandler({keycode:VK_ENTER})" style="max-width: 600px; max-height: 80px; overflow: hidden; top: 600px; padding: 7px; left: 40px; font-size: 22px; display: none; position: absolute; border: 2px solid rgb(197, 195, 195);"></div><div id="rek_button2" onmousemove="rek_sel=1;rekBox();" onclick="rek_sel=1;keyHandler({keycode:VK_ENTER})" style="padding: 7px; top: 600px; max-width: 300px; left: 920px; font-size: 22px; display: none; max-height: 80px; overflow: hidden; position: absolute; border: 2px solid rgb(197, 195, 195);"></div></div>'+
			'<div id="pstream" style="width:85%;margin:4px;font-size:96%;text-align:left;color:#EEEEEE;position:absolute;	left:0px;	top:0px;">'+
			'<div style="float:left;"><div id="pstr" style="float:left;margin-top: 5px;"></div></div><div id="player_time" style="float:left;margin: 0px 4px;">'+$_("widget_time").innerHTML+' </div><div id="infR" style="float:left;    margin: 0px 4px;"></div><div id="infPl" style="float:left;    margin: 0px 4px;"></div></div>'+
			 '<div id="buttonTop" style="float:right;margin-right:10px;"><div id="qual_text"></div>    <div id="exit_text"></div></div>'+
			 '<div id="loading" style="text-align: center;display:none;margin-top:20%;"><img src="'+_img("_ST_b_loading.gif")+'"/></div>'+		
		'<div id="playerBottom" style="position:absolute;top:78%;left:0px;width:100%;height:158px;">'+
				'<div id="arrowtime" style="color:black;margin-top: -22px;border-radius: 4px;margin-top: -22px;padding: 2px 6px;height: 22px;font-size: 19px;text-align: center;background-color: rgb(204, 204, 204);position: absolute;"></div>'+
				'<div id="progressBarClick" style="width:100%;height:12px;background-color:#cccccc;position: absolute;">'+				
						'<div id="progressBarStatus" style="float:left;height:100%;background: #ad1c36;"> </div>'+
						'<div id="progressBall" style=" width: 20px;height: 20px;margin-top: -4px;background: #ad1c36;float: left; -moz-border-radius: 10px;border-radius: 10px;"></div>'+
						'<div id="progressBuffer" style="float: left;height: 100%;display:none;background-color:#ffcccc;"> </div>'+				
				'</div>'+
				'<div style="background: '+rgba("rgba(17,19,19,0.56)")+';height: 86px;width: 100%;padding:4px 0px 0px 0px;margin-top:8px;">'+
					'<div style="width: 243px;padding-right: 12px;height: 23px;margin-top: 2px;font-size: 26px;color: rgb(203,0,32);float: right;text-align: right;"> <span id="remainingTime" style="color:rgb(255,255,255);"></span> <span id="totalTime" style=" color: #EEEEEE;"></span></div>'+
					'<div id="ptt" style="float: left;margin-top: -15px;margin-left: 13px;text-align: center;width: 98%;z-index: 2;color: #EEEEEE;clear: both;word-break: break-word;overflow: hidden;height: 80px;"></div>'+
					'<div id="epg_full" style="height: 78px;top: 19px; left: 25%; display: none;position: absolute;overflow: hidden;font-size: 22px;"></div> '+
				'</div>'+
				'<div id="buttonLayout" style="width:100%;text-align:center;padding:5px;background:'+rgba("rgba(17,19,19,0.44)")+'">'+
					'<div id="stop"></div>'+
					'<div id="play"></div>'+
					'<div id="rewind"></div><div id="forward"></div> <div id="option"></div> <div id="lastview"></div>  <div id="prev"> </div>'+
					'<div id="next"></div> '+
				'</div>'+
			'<div id="chat" style="width: 280px; height: 100%; top: 0px; left: 1000px; display: none; position: absolute; background-color: black;"></div><div id="thumb" style="top: 534px; left: 300px; width: 128px; height: 72px; overflow: hidden; display: none; padding: 2px; background-color: black; position: absolute;"></div>'+
		'</div>');
	for(var i in allPlayerButton){
		if(i=="play") var dop='<div id="recovery" onclick="trpt();" style="position:absolute;font-size:70%;text-align:center;"></div>';
		else dop='';
		//$_(i).style.float="left";
		$_(i).style.margin="2px 2px 0px 0px";
		$_(i).style.borderRadius="5px";
		$_(i).style.textAlign="center";
		$_(i).style.display="inline-block";
		if(allPlayerButton[i]["row"][1]==1) $_(i).style.width="10%";
		$_inner(i,dop+"<img align='center' style='margin:auto;width: 100%;max-width: 55px;height: 50px;' src='"+_img(allPlayerButton[i]["img"])+"' />");
	}
	if(platform=="android-device") {		
		var meta = document.createElement('meta');
		meta.name = "viewport";
		meta.content = "width=1280";
		document.getElementsByTagName('head')[0].appendChild(meta);		
	}
	
    FXMLPage.preStyle();
	inited=true;
	console.log("OK INITED");
	}catch(e){
		console.log("ERR INITED");
		console.log(e);
		Main.popUp("Error 0 INITED: "+e.message);
	}
}


var ext_player=false,send,ptext="";
var nupd=0;
function initmain(){
	try{
		setInterval(function(){
			nupd++;
			if(timestamp<3&&nupd%2==1) return;	
			if(user!=null&&handler!="player") autoexport("user");
			if(Main.GL["ts"]==1||TS) autoexport("timer");	
			
		},180000);
		
		$_("main").focus();
		if(typeof Main.GL =="undefined") Main.setDefault(true);
		if(typeof Main.GL['JTVRegion']=="undefined") Main.setDefault(true);	
		console.log(Main.GL);
		Main.GL["buffer"]=2;
		Main.GL["zakladki.xml"]='_FPZakladki_ / _FPRaznoe_';
		Main.GL["zakladkiSerials.xml"]='_FPZakladki_ / _FPSeriali_';
		Main.GL["zakladkiFilms.xml"]='_FPZakladki_ / _FPFilmi_';
		Main.GL["zakladkiIPTV.xml"]='_FPZakladki_ / IPTV';
					
		if(Main.series=="C"||Main.series=="D") box_low2=true;
		
	
		if($_("startlogo")!=null) $_("startlogo").style.display="none";

		$_("main").style.color=f_cols[Main.GL["color"]];
		Main.starturl="about:blank";
		
		if(uaJ=="lgw2"){
			if(Main.readFileC("v")!="1"){
				Main.writeFile("settings",JsonSerialize(Main.GL));
				Main.writeFileC("v","1");
			}
		}
		country=countries[Main.GL["country"]];
		Main.inf("_FPInicializaciya_ _FPpleera_");
		Main.inf(uaJ);
		initPlayer();
		//Main.inf("_FPChtenieNastroekPoiska_");
		//readGl();
		statusbar("_FPOzhidanie_ _FPmenu_..");
		title_width=Math.round(540-ch_size*1.6-ch_height*1.2-12);	

		mtimer=null;
		//mtimer=setTimeout("if(count==0) {Main.inf('Повторная загрузка...');Main.Request(curPage.XML_URL);}",5500);		
		
		
		enteresObj=JsonParse(Main.readFile("enteres"));
		Main.writeFile("searches","");
		userTop=JsonParse(Main.readFile("datas"));
		
		if(enteresObj==null) enteresObj=[];
		if(userTop==null) userTop={};
		historyObj=JsonParse(Main.readFile("history"));
		if(historyObj==null) historyObj=[];
		
		var k=0,ln=historyObj.length;
		for(var i=0;i<ln;i++) {
			if(historyObj[i-k]==null){
				historyObj.splice(i-k,1);
				k++;
				continue;
			}
			if(typeof historyObj[i-k]["xml_url"]=="undefined") {
				historyObj.splice(i-k,1);
				k++;
			}
		}
		console.log(historyObj);
		ftimes=JsonParse(Main.readFile("times"));
		/*if(ftimes!=null){
			for(var i in ftimes){
				var tmp=ftimes[i];
				delete ftimes[i];
				if(tmp.lentgh<3) tmp[2]=10;
				ftimes[i.substr(0,10)]=tmp;
			}
		}*/
	
		
		console.log("step 0");
		statusbar("_FPOzhidanie_ _FPmenu_...");
		

		var s=Main.readFile("epg_set");
		console.log(s);
		if(s!="") epg_arr=JsonParse(s);
		else epg_arr={};

		console.log("step 1");
		insetCount=0;
		booting=false;
		if(Main.GL['recovery']=="true"||Main.GL['recovery']===true||Main.GL['recovery']==1){
			statusbar("_FPVozobnovlenie_");
			var stinset=-1;
			//console.log("readFile ");
			for(i=0;i<insetMax;i++) {
				s=Main.readFile("url"+i);
				//console.log("readFile "+i+s);
				if(s!="") {
					if(JsonParse(s)!=null) {
						oInset.push(OeInit(Inset));
						if(oInset[oInset.length-1].get("a")=="1") stinset=oInset.length-1;
					}
				}
			}
			if(oInset.length==0) oInset.push(OeInit(Inset));
			statusbar("_FPVozobnovlenie_.");
			if(stinset>-1) insetActive=stinset;	
			else{
				insetActive=parseInt(Main.readFile("urlInset"));
			}
			
			if(isNaN(insetActive)) insetActive=0;			
			else if(typeof oInset[insetActive]=='undefined') insetActive=oInset.length-1;

			insetCount=oInset.length;
			statusbar("_FPVozobnovlenie_..");
			renderInset();
			listInset();
			console.log(oInset[insetActive].INC);
			setTimeout("if(oInset[insetActive].INC==-1) oInset[insetActive].navigateHist(-1);",1000);
		}
		else{
			statusbar("_FPLoad Start page_");
			oInset.push(OeInit(Inset));
			console.log("step 2");
			Main.inf("");
			renderInset();
			insetCount=oInset.length;
			gotoStart();
		}
		
		
		
		
		vk_showaudio("autostart");
		try{
			if(!app_cors){
				xhrt2 = null;
				xhrt2 = new XMLHttpRequest();
				xhrt2.onreadystatechange = function (){
					if (xhrt2.readyState == 4){
						if(xhrt2.status==200){
							app_cors_orig=app_cors=true;
							app_cors_referer=0;
							ptext=encodeURIComponent(xhrt2.responseText.substring(0,1000));	
						}
					}
				};
				xhrt2.open('GET', "http://staticdata.appfxml.com/staticfiles/cors.html",true);
				xhrt2.send();
			}
			else ptext="no";
		}catch(e){
			console.log(e);
		}
		setTimeout(function(){
			if(document.location.href.indexOf("operatv.obovse.ru")>0&&uaJ=="android"){				
				Main.inf("_FPIt is recommended to use an android application_ Install apk application",1800);
			}
		},9000);
	}
	catch(e){
		console.log(e);
		Main.popUp("Err initmain:<br>"+e.message,5000);
		
	}	
	updateWeather();
}
if(!document.getElementsByClassName){
	document.getElementsByClassName=function(cls, node, tag)
	{
	    if(! node) node = document;
	    if(! tag)  tag  = '*';
	    var them = node.getElementsByTagName(tag),
	        rez  = [];
	    for(var notI = 0; notI < them.length; ++notI)
	        if(them[notI].className == cls) rez.push(them[notI]);
	    return rez;
	};
}
function pqrs(){
	console.log("pqrs");
	try{
	if(gV(Main,"mac").match(/(undefined|file not|file...not)/))	{
		Main.writeFileC("ID","");
		Main.writeFile("ID","");
		Main.mac=undefined;
	}

	if(Main.mac==undefined) {
		if(lg_uid.length>11) {
			Main.mac=lg_uid;
			console.log("Mai n.mac==lg_uid "+lg_uid);
			model="lgusb";			
		}
		else{
			Main.virtual=1;
			console.log("VIRT0="+Main.virtual);
			var s=Main.readFileC("ID");
			if(s!=""&&s.length>=12) Main.mac=s;
			else {
				s=Main.readFile("ID");
				if(s!=""&&s.length>=12) Main.mac=s;
			}
		}	
		if(Main.mac!=undefined) {
			if(Main.mac=="file%20not%20found."||Main.mac=="file not found."||Main.mac.length!=12) Main.mac=undefined;
		}
		if(Main.mac==undefined) {
			console.log("Mai n.mac==undefined2");
	
			Main.popUp("Generate unique ID");
			var pref={"polaroid":"pd","finlux":"fn","telefunken":"tf","digihome":"dg","tizen":"st","smart-tv":"sa","toshiba":"t",
					"hisense":"h","vestel":"et","android":"a","skyworth":"sk","viera":"pa","lg":"lg",
					"philips":"ph","sony":"s","tcl":"tc"};
			var bid="";
			$.each(pref, function(i, val ) {
				if(ua.indexOf(i)!=-1&&bid=="") bid=val;
			});
			var m=ua.match(/\(.*?\)/g);
			if(m!=null){
				$.each(m, function(i, val ){
					var d=val.match(/([\d]+)/g);
					if(d!=null) bid+=d.join("");
				});
			}
			Main.mac=(bid.substr(0,6)+reverseString(ip2long(ipG))+reverseString(Date.now())).substr(0,12);
			Main.popUp("First run generate unique ID<br>"+Main.mac);
			Main.writeFileC("ID",Main.mac);
			Main.writeFile("ID",Main.mac);
			return;
		}
		else{
			Main.writeFileC("ID",Main.mac);
			Main.writeFile("ID",Main.mac);
		}
	}
	else{
		Main.mac=Main.mac.replace("array()","");
		Main.mac=Main.mac.toLowerCase();
		if(platform=="sams") return;
		Main.writeFileC("ID",Main.mac);
		Main.writeFile("ID",Main.mac);
	}
	if(Main.mac.match(/(;|:)/)) Main.mac=Main.mac.substr(0,12);
	Main.mac=Main.mac.replace("array()","");
	Main.mac=Main.mac.toLowerCase();
	if(Main.serial==undefined) Main.serial=Main.mac;
	else if(Main.serial=="nonundefined"||Main.serial=="undefined") Main.serial=Main.mac;
	else if(Main.serial!=Main.mac) {
		Main.writeFile("IDS", Main.serial);
		Main.writeFileC("IDS", Main.serial);
	}
	
	var idS=Main.readFile("IDS");
	if(idS=="") idS=Main.readFileC("IDS");
	if(idS!=""&&Main.serial==Main.mac) Main.serial=idS;
	if(Main.serial=="nonundefined"||Main.serial=="undefined") Main.serial=Main.mac;
	oID=Main.readFile("oID");
	if(oID=="") oID=Main.readFileC("oID");

	}
	catch(e){
		console.log(e);
		Main.popUp("Error load step 2: "+e.message);
	}
}


function nmlz(s){
	s=trim11(s.replace(/<.*?>/g," ").replace(/сезон \d+/i,"").replace(/серия \d+/i,"").replace(/[\(\):\/\-!\?,\.\|]/g," "));
	s=s.replace(/\s+/g," ");
	return s;
}
 function totrim(s) {
	return s.replace(/^[\s\uFEFF\xA0]+|[\s\uFEFF\xA0]+$/g, '');
}

function trim11 (str) {
    str = str.replace(/^\s+/, '');
    for (var i = str.length - 1; i >= 0; i--) {
        if (/\S/.test(str.charAt(i))) {
            str = str.substring(0, i + 1);
            break;
        }
    }
    return str;
}


function grm(min, max) {
	  return Math.floor(Math.random() * (max - min)) + min;
}


function ParseError(message){
	  this.message = message || "";
	  this.name = "ParseError";
};
	ParseError.prototype = new Error;

	function shellwords(line){
		try{
		//console.log(line);
	  var words = _.map(line.split(/(\".*?\")/), function(block){
	    var matches = block.match(/^\"(.*)\"$/);
	    if (matches){
	      return matches[1];
	    } else {
	      return block.split(/ +/);
	    }
	  });
	  words = _.flatten(words);
	  words = _.compact(words);
	  if (_.detect(words, function(word){ return word.match(/\"/)})){
	    throw new ParseError("Unmatched quote");
	  }
		
	  return words;
	  }
		catch(e){
			console.log(e);
			Main.popUp(e.message, 2000);
		}
	}
parseCURL = function(s) {
  console.log(s);
  if (0 != s.indexOf('curl ')) return;
  s=s.replace(/\\"/g,"--uquote-");
  var args = rewrite(shellwords(s));
  //console.log(args);
  var out = { method: 'GET', header: {} };
  var state = '';

  args.forEach(function(arg){
    arg=arg.replace(/--uquote-/g,"\"");
    switch (true) {
      case isURL(arg):
        out.url = arg;
        break;

      case arg == '-A' || arg == '--user-agent':
        state = 'user-agent';
        break;

      case arg == '-H' || arg == '--header':
        state = 'header';
        break;

      case arg == '-d' || arg == '--data' || arg == '--data-ascii':
        state = 'data';
        break;

      case arg == '-u' || arg == '--user':
        state = 'user';
        break;

      case arg == '-I' || arg == '--head':
        out.method = 'HEAD';
        break;

      case arg == '-X' || arg == '--request':
        state = 'method';
        break;

      case arg == '-b' || arg =='--cookie':
        state = 'cookie';
        break;

      case arg == '--compressed':
        out.header['Accept-Encoding'] = out.header['Accept-Encoding'] || 'deflate, gzip';
        break;

      case !!arg:
        switch (state) {
          case 'header':        	  
            var field = parseField(arg);
            field[1]=field[1];
            out.header[field[0]] = field[1];
            state = '';
            break;
          case 'referer':
            out.header['Referer'] = arg;
            state = '';
            break;
          case 'user-agent':
            out.header['User-Agent'] = arg;
            state = '';
            break;
          case 'data':
            if (out.method == 'GET' || out.method == 'HEAD') out.method = 'POST';
            out.header['Content-Type'] = out.header['Content-Type'] || 'application/x-www-form-urlencoded';
            out.body = out.body
              ? out.body + '&' + arg
              : arg;
            state = '';
            break;
          case 'user':
            out.header['Authorization'] = 'Basic ' + btoa(arg);
            state = '';
            break;
          case 'method':
            out.method = arg;
            state = '';
            break;
          case 'cookie':
            out.header['Set-Cookie'] = arg;
            state = '';
            break;
        }
        break;
    }
  });

  return out;
};

/**
 * Rewrite args for special cases such as -XPUT.
 */

function rewrite(args) {
  return args.reduce(function(args, a){
    if (0 == a.indexOf('-X')) {
      args.push('-X');
      args.push(a.slice(2));
    } else {
      args.push(a);
    }

    return args;
  }, []);
}

/**
 * Parse header field.
 */

function parseField(s) {
	
  return s.split(": ");
}

/**
 * Check if `s` looks like a url.
 */

function isURL(s) {	  
  var res = s.match(/(^https?:\/\/)/g);
  if (res == null)
    return false;
  else
    return true;
}

function ext_focus(b){
	console.log(select);
	if(b==null) {
    	handler="menu";
		oInset[insetActive].focused(0);
	}
	
	handler="ext";
	try{
		$_("frame-id").contentWindow.postMessage({'cmd': 'focus','text': ''}, "*");
	}
	catch(e){console.log(e);}
}
function ext_close(){
	    handler="menu";
    	//tmf();
    	$_inner("ext","");
    	$_("ext").style.display="none";
}
var ccread=0;
window.addEventListener('message', function (event) {	
	if(pmode=="playerjs"&&(handler=="player"||handler=="qual")){
		uplayer[pmode].message(event);
		return;
	}
	console.log("IN MESSAGE: "+event.data.cmd+"="+event.data.text);

	var a=["ID","IDS","ts","servC","lastdata","hm"].concat(allfs).concat(["times","epg_set"]);   
	if(event.data.cmd == "exit"||event.data.text == VK_RED) {
    	ext_close();
    }
    else  if (event.data.cmd == "alert") {
    	if(event.data.text.indexOf("playVideo:")==0){
    		console.log("inner player");
    		$_("ext").style.display="none";
    		$_("frame-id").contentWindow.postMessage({'cmd': 'innerplay','text': ''}, "*");
			playMedia(event.data.text.split("playVideo: ")[1]);
			handler="player";
			console.log("handler "+handler);
			return;
		}
    	if(event.data.text.indexOf("OPEN_VAST")>=0){
    		//var myImage = new Image(1, 1);
    		//myImage.src = "";
    	}
    }
    else if (event.data.cmd == "keyHandler") {
    	if(event.data.text == VK_PAGE_UP||event.data.text == VK_PAGE_DOWN){
    		handler="menu";
	    	oInset[insetActive].focused(-1);
			
			$_("frame-id").contentWindow.postMessage({'cmd': 'unfocus','text': ''}, "*");
    	}
    	else{
    		handler="ext";
    		keyHandler({'keycode':event.data.text});
    	}
    } 
    else if (event.data.cmd == "innerplay") {
    	handler="player";
    	keyHandler({'keycode':event.data.text});
    }
    else if (event.data.cmd == "Handler") {
    	handler="menu";
    	keyHandler({'keycode':event.data.text});
    }
    else if (event.data.cmd == "toinner") {
    	if(event.data.text){
	    	handler="menu";
	    	oInset[insetActive].focused(-1);
			
    	}
    }
    else if (event.data.cmd=="onload") {
    	if(ifrrw){ 		
    		for(var i in a){
    			$_("ifrrw").contentWindow.postMessage({'cmd': 'read'+'File','text': a[i]}, "*");
    			if(i<4) $_("ifrrw").contentWindow.postMessage({'cmd': 'read'+'FileC','text': a[i]}, "*");
    		}
    	}
    }
    else if (event.data.cmd.indexOf("read"+"FileCcook")==0) {
    	FileObjC[event.data.cmd.substr(13)]=event.data.text;
    }
    else if (event.data.cmd.indexOf("read"+"File")==0) {
    	ccread++;
    	FileObj[event.data.cmd.substr(8)]=event.data.text;
    	if(!inited) {
    		if(ccread>=a.length) {
    			if(prload) Main.Onload();
    			else ifrreaded=true;
    		}
			if(ccread==1) loadinfo("_FPSchitivanieNastroek_ <span id='numD'> </span> ..." );
    		$_inner("numD",ccread+"/"+a.length);
    	}
    	
    }
    else if (event.data.cmd == "display" && $_("main").style.display!=event.data.text) {
    	//return;
    	$_("main").style.display=event.data.text;
    	if(event.data.text=="none") {
    		$_("ext").style.top="0px";
    		$_("ext").style.height="100%";
    		$_("frame-id").style.height="100%";
    		$_("frame-id").style.overflowY="hidden";
    		$_("frame-id").style.webkitTransform="scaleY(1.0)";
    		$_("frame-id").style.transform ="scaleX(1.0)";
    		$_("frame-id").style.OTransform  ="scaleX(1.0)";
    		$_("frame-id").style.msTransform  ="scaleX(1.0)";
    		$_("frame-id").style.MozTransform  ="scaleX(1.0)";
    	}
    	else {
    		$_("ext").style.top="43px";
    		$_("frame-id").style.height="640px";
    		$_("ext").style.height="640px";
    		$_("frame-id").style.webkitTransform="scaleX(1.13)";
    		$_("frame-id").style.transform ="scaleX(1.13)";
    		$_("frame-id").style.OTransform  ="scaleX(1.13)";
    		$_("frame-id").style.msTransform  ="scaleX(1.13)";
    		$_("frame-id").style.MozTransform  ="scaleX(1.13)";
    	}
    }
}, false);

var emptyCh={"title":"_FPZdesPusto_","description":"","stream_url":"","logo_30x30":"","playlist_url":""};


var xhrParse,abortedParse=false,assyncTimer=null,selfpages={};    

function OpenUrl(url,n){
	
	if(n!=null)	{
		url["navigateurl"]=n;
	}
	oInset[insetActive].navigate(url);
	//Main.RequestUrl(url);
}
function OpenGoBack(){
	tmf();
}  

function collect(a, b){
    var d = {};

    for(p in a){
        d[p] = a[p];
    }
    for(p in b){
        d[p] = b[p];
    }
    return d;
}

var xmlToJSON = (function () {

    this.version = "1.3.4";

    var options = { // set up the default options
        mergeCDATA: true, // extract cdata and merge with text
        grokAttr: true, // convert truthy attributes to boolean, etc
        grokText: true, // convert truthy text/attr to boolean, etc
        normalize: true, // collapse multiple spaces to single space
        xmlns: true, // include namespaces as attribute in output
        namespaceKey: '_ns', // tag name for namespace objects
        textKey: '_text', // tag name for text nodes
        valueKey: '_value', // tag name for attribute values
        attrKey: '_attr', // tag for attr groups
        cdataKey: '_cdata', // tag for cdata nodes (ignored if mergeCDATA is true)
        attrsAsObject: true, // if false, key is used as prefix to name, set prefix to '' to merge children and attrs.
        stripAttrPrefix: true, // remove namespace prefixes from attributes
        stripElemPrefix: true, // for elements of same name in diff namespaces, you can enable namespaces and access the nskey property
        childrenAsArray: false // force children into arrays
    };

    var prefixMatch = new RegExp(/(?!xmlns)^.*:/);
    var trimMatch = new RegExp(/^\s+|\s+$/g);

    this.grokType = function (sValue) {
        if (/^\s*$/.test(sValue)) {
            return null;
        }
        if (/^(?:true|false)$/i.test(sValue)) {
            return sValue.toLowerCase() === "true";
        }
        if (isFinite(sValue)) {
            return parseFloat(sValue);
        }
        return sValue;
    };

    this.parseString = function (xmlString, opt) {
        return this.parseXML(this.stringToXML(xmlString), opt);
    }

    this.parseXML = function (oXMLParent, opt) {

        // initialize options
        for (var key in opt) {
            options[key] = opt[key];
        }

        var vResult = {},
            nLength = 0,
            sCollectedTxt = "";

        // parse namespace information
        if (options.xmlns && oXMLParent.namespaceURI) {
            vResult[options.namespaceKey] = oXMLParent.namespaceURI;
        }

        // parse attributes
        // using attributes property instead of hasAttributes method to support older browsers
        if (oXMLParent.attributes && oXMLParent.attributes.length > 0) {
            var vAttribs = {};

            for (nLength; nLength < oXMLParent.attributes.length; nLength++) {
                var oAttrib = oXMLParent.attributes.item(nLength);
                vContent = {};
                var attribName = '';

                if (options.stripAttrPrefix) {
                    attribName = oAttrib.name.replace(prefixMatch, '');

                } else {
                    attribName = oAttrib.name;
                }

                if (options.grokAttr) {
                    vContent[options.valueKey] = this.grokType(oAttrib.value.replace(trimMatch, ''));
                } else {
                    vContent[options.valueKey] = oAttrib.value.replace(trimMatch, '');
                }

                if (options.xmlns && oAttrib.namespaceURI) {
                    vContent[options.namespaceKey] = oAttrib.namespaceURI;
                }

                if (options.attrsAsObject) { // attributes with same local name must enable prefixes
                    vAttribs[attribName] = vContent;
                } else {
                    vResult[options.attrKey + attribName] = vContent;
                }
            }

            if (options.attrsAsObject) {
                vResult[options.attrKey] = vAttribs;
            } else { }
        }

        // iterate over the children
        if (oXMLParent.hasChildNodes()) {
            for (var oNode, sProp, vContent, nItem = 0; nItem < oXMLParent.childNodes.length; nItem++) {
                oNode = oXMLParent.childNodes.item(nItem);

                if (oNode.nodeType === 4) {
                    if (options.mergeCDATA) {
                        sCollectedTxt += oNode.nodeValue;
                    } else {
                        if (vResult.hasOwnProperty(options.cdataKey)) {
                            if (vResult[options.cdataKey].constructor !== Array) {
                                vResult[options.cdataKey] = [vResult[options.cdataKey]];
                            }
                            vResult[options.cdataKey].push(oNode.nodeValue);

                        } else {
                            if (options.childrenAsArray) {
                                vResult[options.cdataKey] = [];
                                vResult[options.cdataKey].push(oNode.nodeValue);
                            } else {
                                vResult[options.cdataKey] = oNode.nodeValue;
                            }
                        }
                    }
                } /* nodeType is "CDATASection" (4) */
                else if (oNode.nodeType === 3) {
                    sCollectedTxt += oNode.nodeValue;
                } /* nodeType is "Text" (3) */
                else if (oNode.nodeType === 1) { /* nodeType is "Element" (1) */

                    if (nLength === 0) {
                        vResult = {};
                    }

                    // using nodeName to support browser (IE) implementation with no 'localName' property
                    if (options.stripElemPrefix) {
                        sProp = oNode.nodeName.replace(prefixMatch, '');
                    } else {
                        sProp = oNode.nodeName;
                    }

                    vContent = xmlToJSON.parseXML(oNode);

                    if (vResult.hasOwnProperty(sProp)) {
                        if (vResult[sProp].constructor !== Array) {
                            vResult[sProp] = [vResult[sProp]];
                        }
                        vResult[sProp].push(vContent);

                    } else {
                        if (options.childrenAsArray) {
                            vResult[sProp] = [];
                            vResult[sProp].push(vContent);
                        } else {
                            vResult[sProp] = vContent;
                        }
                        nLength++;
                    }
                }
            }
        } else if (!sCollectedTxt) { // no children and no text, return null
            if (options.childrenAsArray) {
                vResult[options.textKey] = [];
                vResult[options.textKey].push(null);
            } else {
                vResult[options.textKey] = null;
            }
        }

        if (sCollectedTxt) {
            if (options.grokText) {
                var value = this.grokType(sCollectedTxt.replace(trimMatch, ''));
                if (value !== null && value !== undefined) {
                    vResult = value;
                }
            } else if (options.normalize) {
                vResult = sCollectedTxt.replace(trimMatch, '').replace(/\s+/g, " ");
            } else {
                vResult = sCollectedTxt.replace(trimMatch, '');
            }
        }

        return vResult;
    }


    // Convert xmlDocument to a string
    // Returns null on failure
    this.xmlToString = function (xmlDoc) {
        try {
            var xmlString = xmlDoc.xml ? xmlDoc.xml : (new XMLSerializer()).serializeToString(xmlDoc);
            return xmlString;
        } catch (err) {
            return null;
        }
    }

    // Convert a string to XML Node Structure
    // Returns null on failure
    this.stringToXML = function (xmlString) {
        try {
            var xmlDoc = null;

            if (window.DOMParser) {

                var parser = new DOMParser();
                xmlDoc = parser.parseFromString(xmlString, "text/xml");

                return xmlDoc;
            } else {
                xmlDoc = new ActiveXObject("Microsoft.XMLDOM");
                xmlDoc.async = false;
                xmlDoc.loadXML(xmlString);

                return xmlDoc;
            }
        } catch (e) {
            return null;
        }
    }

    return this;
}).call({});

if (typeof module != "undefined" && module !== null && module.exports) module.exports = xmlToJSON;
else if (typeof define === "function" && define.amd) define(function () { return xmlToJSON });
function escapeHtml(text) {
	  var map = {
	    '&': '&amp;',
	    '<': '&lt;',
	    '>': '&gt;',
	    '"': '&quot;',
	    "'": '&#039;'
	  };

	  return text.replace(/[&<>"']/g, function(m) { return map[m]; });
}
function getInfoLink(){
	var u=gV(curPage.global,"url");
	if(curPage.XML_URL.indexOf("#submenu")>0) u="";
	if(u==""){
		if(curPage.XML_URL.indexOf("obovse.ru")==-1||curPage.XML_URL.indexOf("mylist.obovse.ru")>0) u=curPage.XML_URL.replace(/(\?|&)?w_lang=.*/,"");
		else {
			for(var i in baseurl){
				if(curPage.XML_URL.indexOf(i.replace("http://",""))>=0) u="file://localparse/"+baseurl[i];
			}
		}
	}
	u=u.replace(/http:\/\/.*?\/obovse.ru\//,"file://");
	return u;
}
function getInfoUrl(url){
	//console.log(url);
	if(url==null) {
		url=gV(gL("XML_URL")||gP("XML_URL"));
	}
	if(url.indexOf("/alexkdpulg.php?list=")>0) url=unescape(url.split("?list=")[1]);
	url=url.replace(/(\?|&)?w_lang=.*$/,"");	
	//console.log("getInfoUrl "+url);
	return url;
}
var userTop={};
function historySave(o){
	try{
	if(gA("is_private")) return;
	console.log("historySave "+handler);
	var xu=gP().XML_URL;
	var ICON=oInset[insetActive].getIcon();
	var TITLE=oInset[insetActive].get("title");
	var curPage=oInset[insetActive];
	if(oInset[insetActive].get("url",-2)=="about:blank") {
		var se=oInset[insetActive].get("s",-2);
		if(se>=0){
			var data=getVars("about:blank");
			if(se!=""&&!ICON.match(/1px\.png/)) if(data["channels"][se]["source"]=="fav"&&gV(data["channels"][se],"logo_30x30")==""){
				console.log("upd img to "+ICON);
				data["fav"][data["channels"][se]["id"]]["logo_30x30"]=ICON;
				setVars("start", data);
			}
		}
	}
		
	if(!xu.match(/^(http|html:\/\/http|vk)/)||xu.match(/(#submenu|no_save)/)||is_ifr()||is_start()||gV(curPage.page.global,"cacheinfo")=="nocache") {
		console.log("NOT Save "+xu+"/"+gV(curPage.page.global,"url"));
		return;
	}
	if(handler=="menu"){
			console.log(o);
		if(!is_local(xu)&&!xu.match(/(#submenu|#archive|no_save|search=)/)&&!TITLE.match(/^Стр. (\d+) \/ (.*)$/)){
			var nx=1;
			var pu=oInset[insetActive].get("url",-2);
			if(pu=="about:blank") {
				var se=oInset[insetActive].get("s",-2);
				if(se>=0){
					var data=getVars("about:blank");
					if(se!=""&&!ICON.match(/1px\.png/)) if(data["channels"][se]["source"]=="fav"&&gV(data["channels"][se],"logo_30x30")==""){
						console.log("upd img to "+ICON);
						data["fav"][data["channels"][se]["id"]]["logo_30x30"]=ICON;
						setVars("start", data);
					}
				}
				nx=6;
			}
			else if(pu.match(/^http:\/\/spiderxml\.com($|#)/)) nx=6;
			if(typeof userTop[xu]=="undefined") userTop[xu]={"c":nx,"title":TITLE,"logo_30x30":ICON,"tp":T.timestamp,"parser":oInset[insetActive].get("p"),"local":oInset[insetActive].get("l")};
			else {
				console.log("set usertop="+userTop[xu]["c"]);
				userTop[xu]["c"]+=1;
				userTop[xu]["tp"]=T.timestamp;
			}
			Main.writeFile("datas", JsonSerialize(userTop));
		}
		else{
			console.log("propusk usertop ");
		}
		if(gV(historyObj[0],"xml_url")!=xu){
			historyObj.unshift({"xml_url":xu,"type":gV(o.parentCh,"type"),"model":model,"hardware":Main.hardware,"time":T.timestamp,"title":TITLE,"icon":ICON});
		}
	}
	else if(handler=="player"){
		if(getSelect()>=0){
			if(gV(historyObj[0],"xml_url")==xu && gV(historyObj[0],"select")==getSelect()){		
				historyObj[0]["start_time"]=curTime;		
			}
			else historyObj.unshift({"xml_url":xu,"model":model,"hardware":Main.hardware,"time":T.timestamp,"select":getSelect(),
				"ch":
				{"logo_30x30":curPage.curCh("logo_30x30"),"title":curPage.curCh("title"),"play_url":playUrl,"stream_url":curPage.curCh("stream_url"),"parser":curPage.curCh("parser"),
				"ident":playElement["ident"],"start_time":curTime,"total_time":totalTime},"title":TITLE,"icon":ICON});
	
		}
	}
	if(historyObj.length>100) historyObj.splice(100,1);		
	Main.writeFile("history",JsonSerialize(historyObj));
	}catch(e){
		console.log(e);
		Main.popUp("Error save history<br>"+e.message, 2200);
	}
}
function incID(){
	Main.REQUEST_ID++;
	console.log("NEW REQ ID="+Main.REQUEST_ID);
	return Main.REQUEST_ID;
}
function pUrl(u,m){
	if(m==null) m="http:";
	if(typeof u=="undefined") return "";
	else if(u.indexOf("//")==0) return m+":"+u;
	else if(u.indexOf("http")==0) return u;
	return u;
}
var incpage=0;

var FXMLPage={
    create: function() {
    	var c = Object.create(this);
    	c.channels=[];	
    	c.request_id=null;
    	c.menu=[];
    	c.style={};
    	c.XML_URL="";
    	c.URL_REQUEST="";
    	
    	c.group=[];
    	c.IFRAMES=[];
    	c.IFRAMES_INSERT=0;
    	c.curCh=null;
    	c.parentCh=null;
    	c.REQUEST_XXX=0;
    	c.source="";
    	c.is_iptv=0;
    	c.hideRight=0;
    	c.REQUEST_ID=null;
    	c.global={};;
    	c.mInset=null;    	
    	c.typeList="list";
    	c.xhrParse=null;
    	c.abortedParse=false;
    	c.assyncTimer=null;
    	c.xhrobjParse=null;	
    	c.sPos={}
    	c.sPosX=0;
    	c.sPosY=0;
    	c.CAS=[];
    	c.count=0;
    	c.posX=0;
    	c.posY=0;
    	c.canceled=0;
    	c.SEARCH_TEMPL="";
    	incpage++;
    	c.inc=incpage;
    	c.input={};
    	c.IS_IFRAME=0;
    	c.is_mark=0;
    	c.is_mark_array={};
    	c.ERR=null;
        return c;
    },
	toTags: function(k,t){
		for(var i=0;i<t.length;i++) if(typeof k[t[i]]=="undefined") k[t[i]]="";
		return k;
	},
	detChxxx: function(v){		
		if(Main.GL['passwordkey']!=""&&Main.Password!=Main.GL['passwordkey']){
			if(v["playlist_url"]!="submenu"&&gV(v,"type")!="enterurl"&&(is_xxx(v["stream_url"])||is_xxx(v["playlist_url"])||is_xxx(v["title"])||is_xxx(v["group"]))){
				console.log("title is xxx");
				this.REQUEST_XXX=1;				
				this.showParrent(v);
				return 1;
			}
			if(gV(v,"is_parent_lock")=="1"){
				this.REQUEST_XXX=1;
				console.log("is_parent_lock is xxx");
				this.showParrent(v);
				return 1;
			}
		}
	},
	cancel: function(){
		//console.trace();
		var c=this;
		if(typeof c.mInset.page=="undefined") c.mInset.page=c;
		console.log("cancel "+c.inc+" "+c.XML_URL);
		c.canceled=1;
		clearTimeout(c.tTimer);
		if(c.xhr!=null) c.xhr.abort();
		if(c.mInset.page.canceled) $_("page_load").src=_img('_ST_page_reload.png');
		delete c.mInset.loadPage;
		sethash();
	},
	oncomplete: function(pq){//s,xml_url,init_dop,sel,orig_xml_url,with_proxy,request_id,mInset
		try{
			/*if(request_id!=this.REQUEST_ID){
				if(ttmac) Main.popUp("complete DIED OLD REQ ID "+request_id+" < "+this.REQUEST_ID, 1000);
				console.log("complete DIED OLD REQ ID "+request_id+" < "+this.REQUEST_ID+"");
				return;
			}*/
			var c=this,data=null;
			if(c.canceled) {
				console.log("canceled o");
				return;
			}
			
			var s=gV(pq,"source");
			console.log(s);
			c.source=s;
			var xml_url=c.XML_URL;
			if(!c.IS_IFRAME){
				if(s=="-histback-"){
					c.cancel();
					pq.mInset.reload();
					return;
				}
				if(s=="-histback1-"){
					c.cancel();
					pq.mInset.navigateHist(-2);
					return;
				}
			}
			if(gV(pq.elCh,"local")=="html"){
				$_("ext").style.display="block";
				
				$_inner("ext", '<iframe onerror="console.log("IFR");console.log(this);" id="frame-id" style="margin-top: 0px; border:none; background-color:black;" width="1280" height="640" src="'+xml_url+'" />');
				//$_inner("ext", '<iframe id="frame-id" style="margin-top: 0px; border:none; " width="1280" height="640">'+s+'</iframe>');

				 
				Main.popUp("<img width='55' src='"+_img("_ST_important.png")+"' style='float:left;padding-right:5px;' /> " +
						"Запущен сайт в iframe<br>" +
						"Меню (красная кнопка) - Закрыть<br>" +
						"CH UP / CH DOWN - Открыть другую вкладку" +
						"",2000);
				handler="ext";
				return;
			}
			else if((s.indexOf("<channel>")>0||s.indexOf("<items>")>0)&&s.indexOf('"channels":[')==-1&&s.indexOf('#EXTINF:')==-1){
				console.log("parse xml");						
				data=parsexml(s);
			}
			else if(apijsUrl==""&&s.indexOf("#EXTINF:")>-1)
			{
				console.log("parse m3u");
				data=parsem3u(s,xml_url);
				if(data.channels.length<1) data = JsonParse(s);		
			}
			else if(c.URL_REQUEST.indexOf("45397/MediaServer")>0){
				console.log("parse hms");
				Main.GL["hms"]=xml_url.substr(7,xml_url.indexOf(":45397")-1);
				console.log("hms1="+Main.GL["hms"]);
				data=parsehms(s);
			}
			else if(c.URL_REQUEST.indexOf("http://"+getip("torrserve")+"/")===0){
				console.log("parse torrserve");
				data=parsetorrserve(s,c.URL_REQUEST);
			}
			else if(c.URL_REQUEST.indexOf("http://"+getip("acestream")+"/server/api")===0){
				console.log("parse ace");
				data=parseacestream(s,c.URL_REQUEST);
			}
			else if(s.indexOf("<track>")>0&&s.indexOf('<location>')>0){
				console.log("parsexspf");						
				data=parsexspf(s);
			}
			else{
				console.log("parse json");
				data = JsonParse(s);
				if(data==null) {
					var s1=s.replace(/[\r\n]/g,"").match(/^(.*?)([\{\[].*[\}\]])/);
					if(s1!=null) {
						if(s1[1]!="") Main.inf(s1[1],600);
						data = JsonParse(s1[2]);
					}
				}
				if(data!=null) Main.typeSource="fxml";
				console.log(data);
				if(data==null&&xml_url.indexOf(".txt")>0) data={channels:parsetxt(s)};
			}
			
			if(pq.init_dop=="selfReNewBookmark"){
				try{
					for(var i=0;i<data.channels.length;i++) if(data.channels[i]["title"]==sel){
						curCh("stream_url",data.channels[i]["stream_url"]);
						curCh()["parser"]="";
						if(orig_xml_url) play_mini(curCh("stream_url"));
						else Main.PlayChannel(pmode);
						return;
					}
				}
				catch(e){
					selfpages[xml_url]=null;
					Main.inf("Ошибка получения ссылки с плейлиста, возможно он сейчас недоступен!",1500);
					console.log(e);
				}
				selfpages[xml_url]=null;
				Main.inf(sel+" не найден в плейлисте!",1500);
				return;
			}
			if(typeof data !="object"||data==null) {
				if(c.IS_IFRAME) data={};
				else {
					c.ERR=404;
					data={"title":c.XML_URL,"before":"<div style='margin-top:30px;margin-left:200px;text-align:left;'><img style='margin-left: -20px;' width='90' src='"+icoerr+"' /><div style='font-weight:bold;font-size:120%;'>Не удается отобразить страницу</div>Проверьте, нет ли опечаток в адресе <span style='font-size:80%;'>"+c.XML_URL+"</span><br>"+
							(s!=""?"Исходный код ответа: <br><div style='font-style: italic;margin: 5px;padding: 3px;max-height:110px;overflow-x:hidden;overflow-y:scroll;'><small>"+escapeHtml(s.substr(0,280))+"</small></div>":"")+"<br>Если все правильно, проверьте сеть Интернет или посмотрите в новостях - может сайт сейчас недоступен или на тех. работах<br><br></div>","typeList":"start","channels":[]};
					data.channels.push({"logo_30x30":"none","position":"hlink","title":"Назад","playlist_url":"cmd:historyback(1);"});
					data.channels.push({"logo_30x30":"none","position":"hlink","title":"Перезагрузить","playlist_url":c.XML_URL,"description":xml_url+"<br>Нажмите, чтобы открыть ссылку<br> Или нажмите Меню / Добавить в закладки (стартовое меню), чтобы сохранить"});
					/*data.channels.push({"logo_30x30":img_dir+"/plus.png","title":ttl+" - публичная ссылка","playlist_url":pq.inputed.text,"local":"public","description":xml_url+"<br>Выбирайте данный пункт, если ссылка лежит открыто в Интернет"});*/
					if(s.match(/(<html|<body)/)) 	data.channels.push({"logo_30x30":"none","position":"hlink","title":"Открыть как HTML","playlist_url":xml_url,"local":"html"});
					data.channels.push({"logo_30x30":"none","position":"hlink","title":"Открыть анонимно","playlist_url":xml_url,"local":"direct"});
					data.channels.push({"logo_30x30":"none","position":"hlink","title":"Открыть через RemoteFork","description":"RemoteFork link<br>_FPNeobhodimRemoteFork_","playlist_url":"http://"+Main.GL["remoteip"]+"/parserlink?"+encodeURIComponent(xml_url),"local":"direct"});
					data.icon="err";
				}
				if(pl_serv<pl_count-1){
					pl_serv++;
					//xhrget(xml_url,init_dop,sel,null,null,request_id);
					//Main.inf('_FPZagruzka_ _FPsIst_ №'+(1+pl_serv),1500,'yellow');
				}
			}
			
			
			console.log("=RES DATA=");
			console.log(data);
			pq.data=data;		
			c.toChannels(pq);	
			}catch(e){
				xhr=null;
				console.log(e);
				Main.inf("_FPOshibkaObrabotki_:"+e,3000);
				if(e.toString().toLowerCase().indexOf("quota")!=-1){
					clearMemory();
				}
				c.toChannels(pq);
			}
	},
	unparse: function(p){
		//if(prs==null) 
		var c=this;
		POST_S="";
		if(c.xhrobjParse!=null){
			console.log("aborted xhrobjParse");
			delete c.xhrobjParse;
		}
		else {console.log("xhrobjParse ok");}
		if(c.canceled) {
			console.log("canceled u");
			return;
		}
		var ch=p.ch;
		var tag=p.tag;
		var pars=ch[tag].split("|");
		pars[0]=gV(pars,0);
		pars[1]=gV(pars,1);
		pars[2]=gV(pars,2);
		
		var link=gV(pars,0);
		if(gV(pars,1)=="selfReNewBookmark"){
			if(gV(selfpages,link)!=""){
				statusbar("from cache "+pars[0],"link");
				c.oncomplete(selfpages[link],link,"selfReNewBookmark");
				return;
			}
		}
		
		if(is_parse_self(link,gV(mInset.page,"XML_URL"))||pars[1]=="selfReNewBookmark"||gV(ch,"addparserident")==1)
			link=addident(link);
		

		c.xhrobjParse = uHelper.create("direct|rf");
		c.xhrobjParse.parse=function(s){
			console.log("res execParse");
			statusbar("off");
			if(s==null){
				if(!c.xhrobjParse.is_remote()) {
					Main.inf("_FPUse RemoteFork for parse this link_!",1500);
					updateRemote();
				}
				if(tag.indexOf("mb")!=0) return;
				else s="";
			}
			if(s==""&&tag.indexOf("mb")!=0){
				Main.inf("Пустая ссылка "+tag+"!",1500);
				if(handler=="player") stopMedia();
			}
			else{
				text=c.parserstr(pars,s);
				if(ch["playlist_url"] != ""){
					console.log("PARSE LENGTH "+text.length);
					if(ch["playlist_url"].indexOf("=postmd5")>0) {
						ch["postmd5"]=text;
						text="postmd5";
					}
					else if(text.length>9000&&ch["playlist_url"].indexOf("#POST")==-1) Main.inf("Слишком длинный параметр GET, замените его на POST в случае ошибки обработки страницы!",1500);
					ch["playlist_url"]=ch["playlist_url"].replace("md5orighash",text);
					if(tag.indexOf("mb")==0) ch["playlist_url"]=ch["playlist_url"].replace("md5mbhash",encodeURIComponent(text));
					else ch["playlist_url"]=ch["playlist_url"].replace("md5hash",encodeURIComponent(text));
				}
				if(ch["stream_url"]!=""){
					if(ch["stream_url"].indexOf("=postmd5")>0) {
						console.log("stream post set 2");
						ch["postmd5"]=text;
						text="postmd5";
					}
					else if(text.length>9000) Main.inf("Слишком длинный параметр GET, замените его на POST в случае ошибки обработки ссылки!",1500);
					if(tag.indexOf("mb")==0) ch["stream_url"]=ch["stream_url"].replace("md5mbhash",text);
					else ch["stream_url"]=ch["stream_url"].replace("md5hash",text);
					
				}
				ch[tag]="";
				var a_pq=p.pq;
				a_pq.elCh=ch;
				p.callback(a_pq);
			}
			
		}
		console.log("unparse "+link);
		c.xhrobjParse.get(link);
			
	},
	parserstr:function(pars,s){
		var x1=-1,x2=-1;
		if(pars[2]=="" && pars[1]=="") var text=s;
		else if(pars[1] == "RegExp"||pars[1] == "regexp"){
			s=s.replace(/\n/g,"").replace(/\r/g,"");					
			try {
				regexp= new RegExp(pars[2],(pars[3]||""));										
				items=regexp.exec(s);
				var ind=parseInt(pars[4])||0;
				if(isNaN(ind)) ind=0;
				text=items[ind];
			} catch (e) {TVXInteractionPlugin.error("Parse RegExp error "+lParams["parser"]+" failed: " + e.message);}						
		}
		else if(pars[1].indexOf(".*?")>=0||pars[2].indexOf(".*?")>=0){
			s=s.replace(/\n/g,"").replace(/\r/g,"");					
			try {
				pg=pars[1]+'(.*?)'+pars[2];
				regexp= new RegExp(pg,"i");										
				items=regexp.exec(s);							
				text=items[1];
			} catch (e) {TVXInteractionPlugin.error("RegExp Parse error "+lParams["parser"]+" failed: " + e.message);}
		}
		else{
			x1=(pars[1]=="") ? 0 : s.indexOf(pars[1]);
			if(x1>-1) x1+=pars[1].length;
			else return "";
			x2=(pars[2]=="") ? -2 : s.indexOf(pars[2],x1);
			if(x2==-2) text=s.substr(x1);
			else if(x2==-1) return "";
			else text=s.substr(x1, x2-x1);	
		}
		return text;
	},
	is_show_rek:function(){//Main.writeFile("xr",""); return 1;
		//try{if(ipCountry=="RU") rek_interval=0.3*3600*1000;}catch(e){}
		rek_last=rek_last||Main.readFile("rek")||0;
		console.log("rek_url="+rek_url);
		console.log("rek_last="+rek_last);
		console.log("rek_num="+rek_num);
		console.log("is_white()="+is_white());
		console.log(T.inetTime-rek_last);
		if(rek_q>9) return 0;
		if(rek_num>0) return 0;
		if(T.inetTime-rek_last>rek_interval&&is_white()){		
			console.log("interval exceed "+rek_interval);
			return 1;
		}
		return 0;		
	},
	adv: function(pq){
		var c=this;
		if(!c.is_show_rek()||!elCh["stream_url"]||timestamp>=3) return 0;
		else {
			stopMedia();
			handler="player";
			is_rek=true;	
			pstream=false;
			paused=false;
			//loadadv('https://raw.githubusercontent.com/InteractiveAdvertisingBureau/VAST_Samples/master/VAST%203.0%20Samples/Inline_Companion_Tag-test.xml',"","start");
			
			loadadv('https://ssp.bidvol.com/vast/pl23611?bundle=com.forknew.beta&storeurl='+encodeURIComponent(gP("XML_URL"))+'&appname=forknewbeta&w='+innerW+'&h='+innerH+'&ifa=123e4567-e89b-12d3-a456-'+Main.mac,"","start");
			statusbar("LOAD AD "+rek_q);
			
			console.log("is_show_rek rek_q="+rek_q);

			rekLife();	
			rek_mode=pq.mode;
			rek_q++;
			rek_last=T.inetTime;
			Main.writeFile("rek", T.inetTime);
			//is_adult=true;			
			rek_type="bidvol";				
			
			return 1;
		}
	},
	dataconfirm:null,
	
	handlerData:function(pq){
		var c=this;
			
		try{
			var data=pq.data;
			var curPage=gP();
			if(data==null) data={};
			var orig_xml_url=c.XML_URL;
			console.log(pq);
			
			if(typeof data["setcookie"]!="undefined") {
					console.log("setcookie");				
					var dm=orig_xml_url.match(rCook);
					if(dm!=null) {dm=dm[3];}
					else dm="localhost";
					console.log("dm="+dm);
					console.log(data["setcookie"]);
					for(var i in data["setcookie"]){
						if(typeof zstorage[dm]=="undefined") zstorage[dm]={};
						zstorage[dm][i]=data["setcookie"][i];
						console.log(JsonSerialize(zstorage));
					}
					if(!gA("is_private")) Main.writeFile("storage", JsonSerialize(zstorage),true);
			}
			if(gV(pq.elCh,"filter")!=""&&$_("vk").style.display!="none"&&gV(data,"cmd").indexOf("stop()")==-1) VK.close(1);
			
			if(typeof data["confirm"]!="undefined") {
				console.log("data[confirm] ");	
				var dm=orig_xml_url.match(rCook);
				var ttl=gV(data["confirm"],"title");
				if(dm!=null) ttl="<div style='font-weight: bold;background: #3b3e40;'>"+dm[3]+"</div>"+ttl;

				confirmed.create(ttl);
				
				confirmed.fun0=function(){
					oInset[insetActive].navigate(data["confirm"]["channel"]);					
				};
				
				return 1;
			}
			if(gV(data,"info")!="") {
				var dm=orig_xml_url.match(rCook);
				if(dm!=null) {
					data.info="<div style='font-weight: bold;background: #3b3e40;'>"+dm[3]+"</div>"+data.info;				
				}
				confirmed.create(data.info);
			}
			if(typeof data["notify"]!="undefined") {
				var dm=orig_xml_url.match(rCook);
				if(dm!=null) {
					data["notify"]=dm[3]+":"+data["notify"];				
				}
				Main.inf(data["notify"],2200);			
			}
			if(gV(data["cmd"])!="") {
				console.log("cmd:"+data["cmd"]);
				var brea=0;
				if(data["cmd"].indexOf("updateLogin(")>=0){
					updateLogin();
				}
				if(data["cmd"].indexOf("setID(")>=0){
					var m=data["cmd"].match(/setID\((.*?),(.*?)\)/);
					console.log(m);
					if(m==null) Main.inf("Error format setID. Must be setID(newID,userSignature)",1500);
					else if(user==null) Main.inf("Error setID. Must be logged in ForkPlayer",1500);
					else if(user["md5"]!=m[2]) Main.inf("Error userSignature setID",1500);
					else {					
						Main.nmc=m[1];
						confirmed.create("Внимание! Если идентификатор "+Main.nmc+" все еще используется на каком-то другом устройстве то оно может потерять доступ к приложению. <br> Сменить идентификатор этого устройства на "+Main.nmc,"_FPAre you sure_?").fun0=function(){
							if(Main.nmc.length==12||Main.nmc.length==14){
								Main.writeFileC("oID",Main.mac);
								Main.writeFile("oID",Main.mac);
								Main.writeFileC("ID",Main.nmc);
								Main.writeFile("ID",Main.nmc);
								Main.writeFileC("ID",Main.nmc);
								Main.mac=Main.serial=Main.nmc;
								Main.inf("OK set ID "+Main.mac,2200);
								updateLogin();
								oInset[insetActive].reload();
							}
							else  Main.inf("Error format ID",1500);
						};
						
					}
					return 1;
				}
				if(data["cmd"].indexOf("historyclear(")>=0){
					var m=data["cmd"].match(/historyclear\((.*?),(.*?)\)/);
					console.log(m);
					if(m==null) Main.inf("Error format historyclear. Must be historyclear(days,userSignature)",1500);
					else if(user==null) Main.inf("Error historyclear. Must be logged in ForkPlayer",1500);
					else if(user["md5"]!=m[2]) Main.inf("Error userSignature historyclear",1500);
					else {
						if(m[1]==-1) historyObj=[];
						else {
							var nh=[];
							for(var i in historyObj){
								if(historyObj[i]["time"]<T.timestamp-3600*24*m[1]) nh.push(historyObj[i]);
							}
							historyObj=nh;
							Main.writeFile("history",JsonSerialize(historyObj));						
						}
					}
				}
				
				if(data["cmd"].indexOf("historyback(")>=0){
					var m=data["cmd"].match(/historyback\((.*?)\)/)[1];
					if(m>0) m*=-1;
					m--;
					console.log("cmd historyback "+m);
					c.mInset.navigateHist(m,data["cmd"].indexOf("reload(")>=0);
					return 1;
				}	
				if(data["cmd"].indexOf("setfon(")>=0){
					var m=data["cmd"].match(/setfon\((.*?)\)/)[1];
					confirmed.create("<img style='height:360px;' src='"+getFon(m)+"' />","Change default background image to").fun0=function(){
						Main.writeFile("mf", m);
						c.preStyle(pq);
					};
					return 1;
				}
				if(data["cmd"].indexOf("info(")>=0){
					var m=data["cmd"].match(/info\((.*?)\)/)[1];
					confirmed.create(m,c.mInset.page.XML_DOMAIN,"OK");
					return 1;
				}
				if(data["cmd"].indexOf("removeHist(")>=0){				
					var m=data["cmd"].match(/removeHist\((.*?)\)/)[1];
					console.log("cmd removeHist "+m);
				}
				if(data["cmd"].indexOf("replacepage(")>=0){
					var m=data["cmd"].match(/replacepage\((.*?)\)/);
					console.log(m);
					curPage.global=c.global;
					curPage.channels=data.channels;
					curPage.renderChannels(getSelect(),"update");
					return 1;
				}
				if(data["cmd"].indexOf("settitle(")>=0){
					var m=data["cmd"].match(/settitle\((.*?),(.*?)\)/);
					console.log(m);
					curPage.channels[m[1]]["title"]=m[2];
					curPage.renderChannels(getSelect(),"update");
				}
				if(data["cmd"].indexOf("setdescription(")>=0){
					var m=data["cmd"].match(/setdescription\((.*?),(.*?)\);/);
					console.log(m);
					curPage.channels[m[1]]["description"]=m[2];					
					curPage.renderChannels(getSelect(),"update");
				}
				if(data["cmd"].indexOf("reload(")>=0){
					var m=data["cmd"].match(/reload\((.*?)\)/)[1];
					console.log("cmd reload "+m);	
					if(m!=""&&m>0){
						var xt=c.XML_URL;
						setTimeout(function(){
							if(xt==c.XML_URL) {
								c.mInset.reload();
							}
						},1000*m);
					}
					else{	
						c.mInset.reload();
					}
					return 1;
				}		
				if(data["cmd"].indexOf("stop()")>=0){
					return 1;
				}
				if(brea) return 1;
			}
			if(typeof data["error"]!="undefined")  {
				is_loadpage(-1);
				Main.inf(data["error"],2200);
				return 1;
			}
		}
		catch(e){
			console.log(e);
			Main.popUp("Error data<br>"+e.message, 2200);
		}
		return 0;	
	},
	showParrent:function(v){
		var c=this;
		console.log("pass to "+gP("XML_URL"));
		if(Main.GL['passwordkey']=="0000") Main.popUp("<img width='35' height='35' src='"+_img("_ST_important.png")+"' style='float:left;padding-right:5px;' /><span style=\"font-size:120%\"><b> _FPParol_ _FPpoumolch_ 0000<b></span><br><i>_FPSmIotk_ _FPparol_ _FPmoV_ <span style='background-color:red;font-size:10px;'>&nbsp;&nbsp;&nbsp;</span> _FPMenu_ -> _FPNastroiki_ -> _FPRodKontr_</i>");
			VK.open({search_on:"_FPDlDostVv_ _FPparol_:",inputId:"unlockpass",type:"password",el:v,oncomplete:function(c){
				if(c.str=='') return;
				else if(Main.GL['passwordkey']==c.str){
					Main.Password=c.str;
					Main.inf("_FPDostupRazreshen_!",1000);
					c.close();
					gA().navigate(c.pq.el);	
					if(Main.Password=="0000") Main.popUp("<b><i>_FPVineSmP_</i></b>");
					else Main.popUp("<i>_FPParolDeistDk_</i>");
				}
				else {Main.inf("_FPParol_ _FPnePodhodit_!",1000);}
				return;
			}
		});
		
	},
	preOpen: function(pq){
		var c=this;
		if(c.detChxxx(pq.elCh)){
			c.showParrent(pq.elCh);		
			return 1;
		}
		if($_(VK.id)==null&&Main.GL["third"]==0&&(0||pq.elCh["playlist_url"].indexOf("searchEngines")==0)&&templic==0&&pq.inputed==null){
			confirmed.create("Поиск в Интернет может вести на сторонние сайты и плейлисты, нажимая _FPProdolzhit_, вы подтверждаете что несёте ответственность за принятие решений о получении доступа к сторонним сайтам к результатам поиска","Внимание!","Больше не показывать|_FPProdolzhit_");
			confirmed.fun0=function(){
				Main.GL["third"]=2;
				Main.writeFile("settings",JsonSerialize(Main.GL));
				pq.mInset.play();
			};
			confirmed.fun1=function(){
				templic=1;
				pq.mInset.play();
			}
			return 1;
		}
		templic=0;
		var xml_url=pq.elCh["playlist_url"];
		if(xml_url=="menu"){
			Main.ShowMenu("onlymenu");
			return 1;			
		}
		else if(xml_url=="confirm"){
			if(gV(pq.elCh,"description")=="") var ttl=pq.elCh["title"];
			else ttl=pq.elCh["description"];
			confirmed.create(ttl);
			confirmed.fun0=function(){
				var el=JsonParse(JsonSerialize(pq.elCh));
				el["playlist_url"]=pq.elCh["confirm"][0];
				oInset[insetActive].navigate(el);					
			};
			return 1;
		}
		else if(xml_url=="cmdSetSync"){
			c.mInset.navigateHist(-2);
			return 1;
		}
		else if(xml_url=="cmdSetSyncImp"){
			is_loadpage(1);
			autoimport("http://cloudflare.appfxml.com/browseraccount/?do=fimport&rev=4&&v="+pq.elCh["menu_url"],c);
			return 1;			
		}
		if(xml_url.match(/^searchEngines(#url|xml)?\|/)){
			var xc=xml_url.split("|");
			xml_url=xc[0];
			pq.inputed={"text":xc[1],"id":""};
		}
		if(pq.elCh["search_on"]!= "" && pq.inputed==null){
			if(pq.elCh["search_on"]=="search"||pq.elCh["search_on"]=="search_on") pq.elCh["search_on"]="_FPVvediteText_";
			VK.open({el:pq.elCh});			
			return 1;	
		}
		if(xml_url.indexOf("searchEngines")==0&&pq.inputed){
			if(pq.inputed.text=="") return 1;
			spider_stat=pq.inputed.text;
			if(pq.inputed.text.match(/^(http|about:|tosettings|cmd|vk:|www\.|html:\/\/)/)||pq.elCh["playlist_url"].indexOf("searchEngines#url")==0){
				xml_url="cmdEnterlist";
			}
			else {
				se=getVars("start").search;
				ch=[];
				function _rds(el){
					return {"logo_30x30":el["logo"],"timeout":10,"position":"list","title":el["title"],"iframe":"3","playlist_url":el["url"].replace("%s",encodeURIComponent(pq.inputed.text))};
				}
				for(var i=0;i<se.sites.length;i++) {
					if(gV(se.sites[i],"dop")==2) ch.unshift(_rds(se.sites[i]));
					else if(gV(se.sites[i],"dop")) ch.push(_rds(se.sites[i]));
				}
				console.log(ch);
				//if(Ch["playlist_url"].indexOf("searchEngines#xml")==0) var dop="?onlyxml=1&";
				//else dop="?";
				//dop+="search="+encodeURIComponent(pq.inputed.text);
				if(ch.length==0){
					is_loadpage(-1);
					Main.inf("Нужно сначала _FPAdd a search engine_ в настройках!",1500);
				}
				else{
					c.XML_URL=c.SAVE_XML_URL=xml_url+"|"+pq.inputed.text+"|"+ch[0]["playlist_url"];
					pq.data={"title":"Поиск "+pq.inputed.text,"channels":ch};
					c.toChannels(pq);
					uHelper.create("directnoheader").hid().getI("http://browser.appfxml.com/gstatic.php?id=spiders#POSTs="+encodeURIComponent(pq.inputed.text));
				}
				return 1;			
			}
		}

		if(xml_url.indexOf("cmdEnterlist")==0) {
			if(pq.inputed.text=="") return 1;
			pq.elCh["type"]="enterurl";
			pq.elCh["title"]=pq.inputed.text;
			xml_url=pq.inputed.text;
			if(xml_url.indexOf("//")>0&&xml_url.indexOf("?")==-1&&xml_url.lastIndexOf("/")!=xml_url.length-1&&!xml_url.match(/\/\/.*\//)) xml_url+="/";
			var ttl=xml_url.replace(/^https?:\/\//,"");
			if(ttl.indexOf("?")>0) ttl=ttl.substring(0,ttl.indexOf("?"));
			
			pq.data={"title":ttl,"icon":_img("_ST_emptydoc.png"),"channels":
				[{"location":Main.applyenter,"type":"enterurl","title":ttl+"","playlist_url":xml_url}]};
			c.XML_URL=c.SAVE_XML_URL=xml_url;
			c.toChannels(pq);
			return 1;			
		}
		
		
		
		Main.lastchannels=null;
		if(c.XML_URL.indexOf("#submenu")>0&&gV(pq.elCh,"type")=="replace"){
			Main.lastchannels=c.channels;
			var n=pq.mInset.get("s",-2);
			pq.mInset.history.pop();
			var t=pq.mInset.get("title");
			pq.mInset.history.pop();
			if(pq.inputed) pq.elCh["title"]=t+"["+n+"="+pq.inputed.text+"]";
			else pq.elCh["title"]=t+"["+n+"="+pq.elCh["title"]+"]";
		}

		if(pq.inputed) {
			if(Main.hardware=="UE32J4500"||true) pq.inputed.text=parseHtmlEnteties(pq.inputed.text);
			Main.lastSearch=pq.inputed.text;
		}	
		c.REQUEST_XML=xml_url;
		c.SEARCH_TEMPL="";
	},
	getTypePos: function (Ch,index){
		if(index==null) index=1;
		if(index>=0) {
			var P=gV(Ch,"position");
			if(P=="") {
				if(gV(Ch,"tvg-shift")=="99") P="fulleditline";
				else if(gV(Ch,"tvg-shift")=="98") P="hlink";
			}
			if(P==""&&gV(Ch,"template")!="") P="html"
			else if(P=="") P=this.typeList||"";
		}
		else P="";
		return P;
	},
	upPos: function (){
		var c=this;
		c.sPos={}
    	c.sPosX=0;
    	c.sPosY=0;
    	c.CAS=[];
    	c.count=0;
    	c.posX=0;
    	c.posY=0;
	},
	addGl: function(search_url,p,title,img){
		if(search_url.indexOf("http")==0){
			if(search_url.indexOf("%s")==-1) search_url=sU(search_url,"search=%s");
			var se=getVars("start").search;
			if(img==null) img="";
			if(title==null) title="";
			var ex=exingl(search_url);
			if(ex>=0){
				se["sites"][ex]["dop"]=1;
				Main.popUp(title+" уже включен в поиск! <br>Отключить можно в Меню/Настройки/Поисковые системы", 2000);
			}
			else{
				var el={"title":title,"url":search_url,"logo":img,"dop":1};
				var els=se["sites"].length;
				if(els>2) els=2;
				se["sites"].splice(els,0,el);
				Main.popUp(title+" установлено вашей поисковой системой! <br>Отключить можно в Меню/Настройки/Поисковые системы", 2000);
			}
			setVars("search",se);
		}
		else Main.popUp(title+" не содержит ссылку!", 2000);		
	},
	addToSearchHist: function(search_url,p,title,img,pq){
		var c=this;
		console.log("addToSearchHist "+search_url);
		var se=getVars("start").search;
		if(p==null) p="site";
		if(img==null) img="";
		if(title==null) title="";
		title=title.replace(/<.*?>/,"");
		var ex=exingl({"title":title,"url":search_url,"logo":img,"type":p});
		for(var i=0;i<se["sites"].length;i++){
			if(se["sites"][i]["dop"]) last=i;
		}
		var t="";
		if(ex>=0){
			last++;
			if(last<ex&&last<se["sites"].length){
				var old=se["sites"][ex];
				se["sites"][ex]=se["sites"][last];
				se["sites"][last]=old;
			}
			if(!se["sites"][ex]["dop"]) t="Включите поиск по этому сайту в Поисковые системы или нажмите здесь, чтобы искать по нему с адресной строки!";
		}
		else if(c.reallinks>1){
			if(se["sites"].length<4) {
				se["sites"].splice(1,0,{"title":title,"url":search_url,"logo":img,"dop":1,"type":p});
				t=c.XML_DOMAIN+"<br>"+title+" включено в список _FPYour search engines_<br>Отключить или изменить можно в Настройках / Поисковые системы или нажмите сейчас здесь";
			}
			else {
				se["sites"].splice(last+1,0,{"title":title,"url":search_url,"logo":img,"type":p});
				//t=c.XML_DOMAIN+"<br>"+title+" добавлен в историю поисковикых систем! <br>Включить можно в Меню/Настройки/Поисковые системы или нажмите сейчас здесь";
				
				confirmed.create("Включить поиск по этому сайту?<br>"+c.XML_DOMAIN,"_FPYour search engines_","_FPEdit_|_FPEnable_|_FPLater_");
				
				confirmed.fun0=function(){
					OpenUrl("about:configsearch#edit:sites:"+(last+1));	
				};
				confirmed.fun1=function(){
					se["sites"][last+1]["dop"]=1;	
					setVars("search",se);
				};
				
			}
		}
		else t="Добавьте поиск по этому сайту в свои Поисковые системы, чтобы искать по нему с адресной строки!";
		setVars("search",se);
		
		if(!c.IS_IFRAME&&t!=""){			
			hint('<img style="float: left; margin: 2px 6px 0px 0px;width: 25px;height: 25px;background: #9e9e9e;" src="http://staticdata.appfxml.com/staticfiles/fimg/page_fav_off_white.png">' +
					t,"kb5");
		}
		
		seSt.push({"url":search_url,"img":img,"title":title,"is_xxx":c.REQUEST_XXX,"text":"","gs":c.IS_IFRAME,"count":c.channels.length,"app_cors":app_cors,"rf":(Main.GL["remote"]>0&&Main.GL["remoteactive"]),"acestream":(Main.GL["aceactive"]||Main.GL["torrserveactive"])});
	},
	renderSidebar: function(){

		$_("top2").style.paddingTop=css_wh(4)+"px";
		$_("top2").style.height=css_wh(36)+"px";
		
		$_("top2text").style.paddingTop=css_wh(2)+"px";	
		$_("top2text").style.marginTop=css_wh(1)+"px";
		$_("top2text").style.fontSize=css_wh(20)+"px";
		$_("top2text").style.height=css_wh(24)+"px";
		
		if(Main.GL["sidebar"]=="1"){
			$_("sidebar").style.display="block";
		
			
			if(sdbar==null){
				var s=Main.readFile("bookmarks");
				if(s!=""){
					var sd=JsonParse(s);
					if(sd==null) sd=[];
					if(typeof sd.push=="undefined") sd=[];		
					for(var i=0;i<sd.length;i++) {
						if(sd[i]["playlist_url"]=="bookmarks/toolbar") {
							sdbar=sd[i]["channels"];
							break;
						}
					}
				}
				var html="";
				console.log(sdbar);
			}
			if(sdbar!=null){
				dop="max-width:"+(($_("sidebar").offsetWidth-12-(sdbar.length*8))/sdbar.length).toFixed(0)+"px;";
				html="";
				for(var i=0;i<sdbar.length;i++){
					if(sdbar[i]==null) sdbar.splice(i,1);
					else{
						if(typeof sdbar[i]["logo_30x30"]=="undefined") sdbar[i]["logo_30x30"]=_img("_ST_emptydoc.png");
						if(sdbar[i]["logo_30x30"].indexOf("http")!=0) sdbar[i]["logo_30x30"]=_img("_ST_emptydoc.png");
						html+="<div id='sdbar"+i+"' title='"+sdbar[i]["title"].replace(/<.*?>/g,"")+FgetSetting(1,["' onmousemove=\"if(handler=='menu'&&(getSelect()!=-2||sdbarSel!="+i+")) {setSelect(-2);sdbarSel="+i+";linkOver();}\" onclick=\"sdbarSel="+i+";sidebar_play();\" ",""]) +
								"style='height:18px;overflow:hidden;border: 2px solid transparent;float:left;padding:0px 3px 0px 1px; margin:0px;"+dop+"'>" +
								"<img onerror=\"onImgError(this,'emptydoc');\" width='20' height='16' style='float: left; padding: 0px 3px 0px 0px;' src='"+_img(sdbar[i]["logo_30x30"])+"' /><div style='margin-top:"+css_wh(-2)+"px;margin-left:23px;'>"+sdbar[i]["title"].replace(/<.*?>/g,"")+"</div></div>";
						}
				}
				$_inner("sidebar",html);
			}
			if(html=="") {
				Main.GL["sidebar"]=0;
				if(getSelect()==-2) {
					setSelect(-1);
					listInset();
				}
				statusbar("_FPBookmark toolbar_ _FPOtkl_! _FPPustayaPapka_");
			}		
			sidebar_sel();
		}
		else {
			$_("sidebar").style.display="none";
		}
	},
	getChf: function(index,m,d){
		var c=this;
		if(m!=null) var dop=" "+m+" "+m+"default";
		else dop="";
		var chf='<div ontouchstart="parent.t_s(event,'+index+');" class="ch default'+dop+'" id="ch'+index+'"'+gV(d)+' sel="0"'+FgetSetting(1,[' onmousemove="if(!this.sel) parent.linkOver('+index+',this);" onmousedown="parent.p_d(this,'+index+');" onmouseup="parent.p_u();" onclick="parent.p_c('+index+');"',""]);
		chf+='>';//<div id="chsel'+index+'" class="default">'
		return chf;
	},
	renderCh: function(Ch,index,dop){
		var c=this;
		Ch["imgsrc"]=gV(Ch,"imgsrc");
		if(Ch["imgsrc"]==""){
			if(gV(Ch,"playlist_url") !="") Ch["imgsrc"]=_img("_ST_open.png");
			else Ch["imgsrc"]=_img("_ST_file.png");
		}
		if(gV(Ch,"imgsrc").match(/^http:\/\/check(true|false)/)) {
			Ch["imgsrc"]=_img((Ch["imgsrc"]=="http://checktrue"?"_ST_checktrue.png":"_ST_checkfalse.png"));
		}		
		
		if(gV(Ch,"display_title")!="") var title=gV(Ch,"display_title");
		else title=gV(Ch,"title");
		if(!Ch.search_on&&(title==""||title==" ")) title=gV(Ch,"playlist_url").replace(/^https?:\/\//,"");
		title=title.toString();
		
		if(Ch.search_on&&Ch.value){
			console.log(Ch);
			var t=title.match(/(.*?:)/);
			if(t) title=t[1];
			else title="";
			if(gV(Ch,"type")=="password") title+=Ch.value.replace(/./g,"*");						
			else title+=Ch.value;
			console.log(title);
		}
		
		
		if(index>0) var lastP=c.getTypePos(c.channels[index-1],(index-1));		
		else lastP="";
		var tekP=c.getTypePos(Ch,index),addbr=0,bef="",html="";;
		if(index>0){
			if(gV(Ch,"br")) addbr=1;
			else if(typeof Ch["br"]!="undefined") addbr=0;
			else if(typeof(Ch["coordination"])=="object") {
				if(Ch["coordination"][0]<1) addbr=1;
			}
			else if(tekP.match(/^(label|list|fulleditline)/)||lastP!=tekP) addbr=1;
			else if(c.sPosX>=(startX-1)) {addbr=1;c.chfullpage=1;}
			if(addbr) {
				if(Ch["before"]) Ch["before"]=Ch["before"].replace(/<br.*?>/,"");
				bef="<br clear=left>";
				c.sPosX=0;c.sPosY++;
			}
			else c.sPosX++;
		}
		else {
			c.sPosX=0;c.sPosY=0;
		}
		c.sPos[index]=[c.sPosX,c.sPosY];
		
		if(tekP!="list") {
			title=title.replace(/<img.*?>/g,"");		
			if(tekP=="bigtile"){
				st_w=10;
				st_h=194;
			}
			else{
				st_w=10;
				st_h=80;
			}
			el_mini=false;
			el_margin=1;
			if(tekP=="label"||tekP=="hlink"){
				return bef+gV(Ch,"before")+c.getChf(index,tekP)+
				'<img id="img'+index+'" src="'+_img("_ST_1px.png")+'" onerror=\"parent.onImgError(this);\" data-src="'+_img(Ch["imgsrc"])+'" class="icon">'+
				'<div id="titleid'+index+'" class="title">'+title+'</div>'+
				'</div></div>'+gV(Ch,"after");
			}			
			if(tekP=="fulleditline"){
				return 	bef+gV(Ch,"before")+c.getChf(index,tekP)+
				'<div id="titleid'+index+'" class="title">'+
				(Ch["imgsrc"].indexOf("http")==0?'<img id="img'+index+'" src="'+_img(Ch["imgsrc"])+'" class="icon">':"")+
				title+'</div></div>'+
				gV(Ch,"after");
			}		

			if(tekP=="html"){
				html+=adop+c.getChf(index,tekP,dop);
				html+= gV(Ch,"template").replace("$title","<span class='title' id='titleid"+index+"'>"+title+"</span>").replace(/\$logo_30x30(.*?["'])/,_img("_ST_1px.png")+"$1 onerror='parent.onImgError(this);' data-src='"+Ch["imgsrc"]+"' class='icon' id='img"+index+"'").replace("$description",gV(Ch,"description"));
				
			}
			else{
				html+=adop+c.getChf(index,"start",dop);
				html+="<div id='rat"+index+"' class='rating'></div>";
				if(Ch["imgsrc"]!="") html+='<img id="img'+index+'" src="'+_img("_ST_1px.png")+'" onerror=\"parent.onImgError(this);\" data-src="'+_img(Ch["imgsrc"])+'" class="icon">';
			
				html+='<div class="name" id="titleid'+index+'"><div class="title">'+title+'</div> </div>';
			
				if(typeof Ch["side_icon"]!="undefined") if(Ch["side_icon"]!="") html+='<img class="side_icon" align="left" src="'+_img(Ch["side_icon"])+'" style="top:-'+st_h+'px;height:'+(st_h-4)+'px;width:'+st_w+'%;">';
			}
			html+='</div>';
			return bef+gV(Ch,"before")+html+gV(Ch,"after");
		}
		if(gV(Ch,"number")!=="") var num=Ch["number"];
		else{
			var num=(index+1);
			if(gV(c.global,"startcontent")>0&&c.XML_URL.indexOf("#submenu")==-1) num-=gV(c.global,"startcontent");
		}
		var img='';	
		if(typeof Ch["logo_search"]!="undefined") Ch["imgsrc"]=Ch["logo_search"];
		
		
		if(gV(Ch,"imgsrc")=="none"||gV(Ch,"imgsrc")=="") {img='<div style="float:left;width:'+Math.round(ch_height*1.2*(css_w(100)/css_wh(100)))+'px;margin: 0px 2px;padding-right: 2px;">&nbsp;</div>';}
		else img='<img id="img'+index+'" class="icon" src="'+_img("_ST_1px.png")+'" onerror="parent.onImgError(this);" data-src="'+_img(Ch["imgsrc"])+'" width="'+Math.round(ch_height*1.2*(css_w(100)/css_wh(100)))+'" height="'+(ch_height-css_wh(4))+'">';	
		var html=c.getChf(index,"list",dop);
		
		html+="<div class='contmenu' id='contmenu"+index+"' style='height:"+ch_height+"px;'>"+
			"<img"+FgetSetting(1,[" onclick=\"parent.getClickInfo('menu',parent.VK_RED);\"",""])+" src='"+_img("http://staticdata.appfxml.com/staticfiles/fimg/menu_qb.png")+"' style='background: inherit;border-radius:0px 4px 4px 0px;position: absolute;height:"+ch_height+"px;width:"+(ch_height)+"px;' /></div>";
	
		if(Ch["imgsrc"]!="hidden") html+='<div id="numch'+index+'" class="numb">'+num+'</div>';
		
		html+=img;
	
			
		
		if(gV(Ch,"infolink")!=""&&Ch["infolink"]!=" "&&gV(Ch,"search_on")==""){
			var ttl='<div class="infolinktitle">'+title+'</div>'+
				'<div class="infolink">'+Ch["infolink"]+'</div>';
		}
		else ttl=title;	
		
	
		if(Ch["stream_url"]=="")  html+="<div id='rat"+index+"' style='float:right;display:none;padding-top:1px;font-size:"+(ch_size*(css_wh(100)/css_w(100))-css_wh(13))+"px;width:"+css_w(31)+"px;'></div>";
	
		
		if(gV(Ch,"search_on")!="") var titlSt=" listsearch";
		else titlSt="";
			
		html+='<div style="overflow:hidden;height: 100%;padding:0px 2px 0px 0px;" id="title'+index+'"><div id="titleid'+index+'" class="title'+titlSt+'">'+ttl+'</div></div>';
		html+="</div>";	

		return gV(Ch,"before")+html+gV(Ch,"after");
	},
	preStyle:function(pq){
		var c=this;
		if(pq==null) pq={"mini":0};
		ch_height=css_wh(35);
		ch_size=css_wh(27);
		$_("main").style.fontSize=css_wh(25)+"px";
		title_width=css_w(510);
		epg_fs=css_wh(21);
		title_pad=css_wh(2);
		
		console.log(ch_size);

		$_("top2").style.zIndex="3";
		$_("top").style.backgroundColor=rgba("rgba(167, 167, 167,0.5)");
		$_("top2").style.backgroundColor=rgba("rgba(116, 116, 116,0.5)");
		
		
		if(Main.GL["pr"]>0) {
			$_("sidebar").style.whiteSpace="nowrap";
			$_("widget_date").style.whiteSpace="nowrap";
			$_("top2text").style.wordBreak="unset";	
		}
		else {
			$_("sidebar").style.whiteSpace="normal";
			$_("widget_date").style.whiteSpace="normal";
			$_("top2text").style.wordBreak="normal";	
		}
		if(showfon&&Main.GL["pr"]>0) {
			if(Main.series!="D"&&Main.series!="C"&&Main.series!="LW"&&uaJ!="dune"&&Main.GL["pr"]<100) 
				var bim="rgba(0,0,0,0."+(100-Main.GL["pr"])+")";
			else bim="";
			$_("pr").style.background=bim;
			
			var u=getFon(Main.readFile("mf"));
			if(!box_low&&!box_low2) {
				console.log("UFON="+u);
				if(pq.mini){
					$_("main").style.background="none";
					if(gV(c.global,"background-image")==""){
						$_("bcg1").style.display="block";
						$_("bcg1").style.backgroundImage="url("+_img(u)+")";
						$_("bcg2").style.display="block";
						$_("bcg2").style.backgroundImage="url("+_img(u)+")";	
					}
				}
				else {				
					$_("main").style.backgroundImage="url("+_img(u)+")";
					$_("main").style.backgroundSize="cover";
				}
			}
		}
		else if (platform=="sams") {
			$_("main").style.background="none";
			$_("pr").style.background="none";
		}
		else {
			$_("main").style.background="none black";
			$_("pr").style.background="none";
		}
		c.setZoom();	
		c.renderSidebar();
	},
	defaultStyles:function(pq){
		var c=this;
		var default_css=[];
		if(box_low2) var disp="float:left;";
		else disp="display: inline-block;";
		
		if(!box_low2) default_css.push("::-webkit-scrollbar-button:single-button {background-color: #bbbbbb;display: block;border-style: solid;height: 10px;width: 10px;}	::-webkit-scrollbar-button:single-button:vertical:decrement {	  border-width: 5px;	  border-color: transparent transparent #555555;	}	::-webkit-scrollbar-button:single-button:vertical:increment {	  border-width: 5px;	  border-color: #555555 transparent transparent transparent;	} ::-webkit-scrollbar {  width: 10px;} ::-webkit-scrollbar-track {  background: #ddd; } ::-webkit-scrollbar-thumb {  background: #888; }::-webkit-scrollbar-thumb:hover {  background: #777; } ");
		
		default_css.push(".start{position: relative;border:0px;text-align:center;"+disp+";overflow:hidden;text-align:center; margin-left:4px;margin-top:1px;height:101px;width:10%;}");
		
		default_css.push(".start .rating{position:absolute;display:none;text-align:left;height:23px;width:28px;padding-top: 5px;padding-left: 5px;font-size:11px;}");
		default_css.push(".start .icon{padding:2px 2px 0px 2px;height:76%;}");
		default_css.push(".start .name{font-size:17px;line-height:0.9;position: absolute;bottom: 0px;width:100%;    max-height: 50%;}");
		default_css.push(".start .title{background: "+rgba("rgba(0,0,0,0.65)")+";border-radius:3px;width: auto;display: "+disp+"    margin: 2px;padding: 1px 4px 4px 4px;}");
		default_css.push(".start .side_icon{position:relative;padding:2px;}");
		
		//default_css.push(".ch {}");
		
		
		if(c.hideRight) var widthCh=99;
		else if(c.is_iptv>2) widthCh=63;
		else widthCh=50.7;
		widthCh-=(3500/innerW);
		default_css.push(".list{text-align:left;border-radius:4px 0px 0px 4px;cursor: default;margin: 2px 0px;width: "+widthCh+"%;height:"+ch_height+"px;}");
		default_css.push(".list .contmenu{position: relative;  float: right;display:none;}");
		default_css.push(".list .numb{float:left;padding-top:2px;font-size: 60%;min-width:38px;text-align:center;}");
		default_css.push(".list .icon{margin: 0px 2px;padding-right: 2px;float:left;}");
		default_css.push(".list .title{"+((c.is_iptv>2)?"width:100%;":"")+""+disp+"float:left;position:relative;"+(box_low2?"":"white-space:nowrap;")+"}");
		default_css.push(".listsearch{background-color:#ddd;color:#333;overflow: hidden;border-radius:4px;padding:3px;margin-top:2px;font-size:85%;width: 90%;height: 68%;}");
		default_css.push(".infolinktitle{height:63%;font-size:80%;overflow: hidden;}");
		default_css.push(".infolink{padding-left:3px;font-size:11px;}");
		
		default_css.push(".default .contmenu{display:none;}");
		default_css.push(".selected .contmenu{display:block;}");
		
		default_css.push(".html{position: relative;"+disp+"vertical-align: top;}");		
		
		default_css.push(".hlink{position:relative;border:0px solid transparent;margin:0px 4px;border-radius: 4px;"+disp+"overflow:hidden;}");
		default_css.push(".hlink .title{overflow: hidden;max-width: 310px;font-size:90%;padding:0px 4px;float:left;height:28px; text-decoration: underline;}");
		default_css.push(".hlink .icon{float:left;height:22px;padding-top:5px;}");
		
		default_css.push(".fulleditline{border:1px solid transparent;width:80%;margin:1px 9%;border-radius: 4px;"+disp+"overflow:hidden;}");
		default_css.push(".fulleditline .title{overflow: hidden;font-size:24px;height:24px;margin:3px;color:#2b2525; background-color: #eee;padding:4px;}");
		default_css.push(".fulleditline .icon{float:right;height:22px;padding-top:2px;}");
		
		default_css.push(".label{position:relative;text-align: left;border-radius: 4px;margin:-2px 4%;font-size:80%;width:92%;"+disp+"overflow:hidden;height:26px;}");
		default_css.push(".label .icon{float:left;height:20px;}");
		
		default_css.push(".default{background:none;}");
		default_css.push(".selected{background:"+rgba("rgba(180, 180, 180, 0.7)")+";}");
		default_css.push(".listselected{color:black;}");
		
		default_css.push(".site{height: 100%;width: 100%;overflow-y: auto;overflow-x: hidden;font-size:"+ch_size+"px;}");
		default_css.push("body{color: "+$_("main").style.color+";margin:0px;padding:0px;height: 100%;width: 100%;overflow: hidden;background-color: transparent;}");
		
		default_css.push("small{font-size:70%;color:gray;}");
		//default_css.push("#scrollsite{}");
		//default_css.push("#content{transform: scale(1.6);}");
		default_css.push(".buttons{position:fixed;top:80%;left:50%;width:47%;margin:2px;display:none;padding:0px 3px 0px 3px;color:#cccccc;font-size:80%;}");
	
		if(c.is_iptv>2){
			var rStyle="left:63%;width:35%;color:rgb(208, 198, 201);";
		}
		else{
			rStyle="left:51%;width:47.2%;";
		}
		rStyle+="top:0px;";
		if(!box_low2) rStyle+="word-break:break-word;";   
		if(c.typeList=="start"&& (!c.is_html||(!c.hascoords&&!c.br) )) rStyle="bottom:75px;right:0px;width:50%;height:30px;overflow:hidden;position:absolute;text-align:right;";
			
		default_css.push(".description{position:fixed;margin:2px;overflow-x:hidden; overflow-y:auto;display:none;padding:0px 3px 0px 3px;font-size:"+(1+ch_size)+"px;"+(rStyle)+"}");
			
		return default_css.join(' ');
	},
	setZoom:function(m){
		$_("main").style.zoom=Main.GL["zoom"]+"%";
		$_("popUp").style.zoom=Main.GL["zoom"]+"%";
		$_("statbar2").style.zoom=Main.GL["zoom"]+"%";
		if(m&&$_("sitebody")!=null){
			Main.popUp("Reload page for changes zoom page", 1500);
			//$_("sitebody").style.zoom=Main.GL["zoom"]+"%";
			//$_("scrollsite").style.height=((innerH*100/Main.GL["zoom"])-siteTop).toFixed(0)+"px;";			
		}
	},
	renderPage:function(pq){
		var c=this;
		console.log("renderPage "+c.inc+" "+c.XML_URL+" ifr="+c.IS_IFRAME);		
		getwh();
		c.setZoom();		
		console.log(pq);
		c.start11=new Date().getTime();
		//console.log(pq);
		console.log(c.channels);
		console.log(c.global);
		if(gV(c.global,"title")!="") c.title=c.global["title"];
		else if(pq.elCh["title"]!="") c.title=pq.elCh["title"];
		else c.title=c.XML_URL;
		breakScreen(getInfoUrl(c.XML_URL));
		if(gV(c.global,"icon")!="") c.icon=c.global["icon"];
		else c.icon=pq.elCh["logo_30x30"];
		$_inner("insetttl"+pq.mInset.id,c.title);
		pq.mInset.title=c.title;
		pq.mInset.icon=c.icon;
		console.log(c.icon);
		var rStyle="";
		if(insetActive==pq.mInset.id){
			c.preStyle(pq);
			
			if(c.channels.length<1) {
				c.global["before"]=gV(c.global,"before")+"<div style='position:absolute;left:15px; top:48px;overflow:hidden;font-size:100%;'><small>_FPZdesPusto_</small></div>";
			}
			
			c.hideRight=0;
			
			
			var siteTop=75;
			if(Main.GL["sidebar"]>0) siteTop=105;
			if(Main.GL["zoom"]!=100) siteTop=$_('panel').offsetHeight;
			siteHeight=innerH-siteTop;
			//$_("site").style.zoom=Main.GL["zoom"]+"%";
			//$_("site").style.height=siteHeight+"px";//((100/Main.GL["zoom"])*100).toFixed(1)+"%";  //85% //89.3%
			$_("site").style.left="0px";
			$_("site").style.top=siteTop+"px";

			//$_("site").style.width=innerW+"px";
			//$_("site").style.height=siteHeight+"px";
			$_("site").style.width="100%";
			$_("site").style.height="100%";
			
			
			if(box_low2) $_("site").style.background="black";
			else if(gV(c.global,"background")!="") {
				if(pq.mini){
				}
				else $_("site").style.background=c.global["background"];
			}
			else if(gV(c.global,"background-image")!="") {
				if(pq.mini){
					$_("bcg1").style.display="block";
					$_("bcg1").style.backgroundImage="url("+c.global["background-image"]+")";
					$_("bcg2").style.display="block";
					$_("bcg2").style.backgroundImage="url("+c.global["background-image"]+")";
				}
				else $_("site").style.background="url("+c.global["background-image"]+")";
			}
			else{
				$_("site").style.background="";
			}
			

			
			if(gV(c.global,"options").indexOf("hidedescription")>=0){
				c.hideRight=1;
			}
			else c.hideRight=0;
			
			
			var hmenu="";
			if(box_low2||Main.GL["pr"]==0) wordBreak="";
			else wordBreak="word-break:break-all;";
			if(c.menu.length){//&&old_url!=curPage.XML_URL
				try{
				var wi=Math.ceil((1270-c.menu.length*9)/c.menu.length);
				var dop="background-color:#596367;";
				hmenu+="<div id='menu' style='"+wordBreak+"margin: 3px 0px 4px -2px;width:100%;float: left;overflow-x:hidden;overflow-y:visible;height:"+Math.ceil(ch_height*0.80+3)+"px;"+dop+"'>";//;
				for (var i = 0; i < c.menu.length; i++)
				{
					var li="";
					if(c.menu[i]["playlist_url"]=="submenu"&&typeof c.menu[i]["submenu"]!="undefined"&&c.menu[i]["submenu"].length){
						li="<ul id='menu"+i+"sub' style='position:absolute;display:none;list-style:none;padding:5px;margin:2px 0px;z-index:2;background: inherit;'>";
						for(var j=0;j<c.menu[i]["submenu"].length;j++){
							var el=c.menu[i]["submenu"][j];
							li+="<li id='menu"+i+"sub"+j+"'"+FgetSetting(1,[" onmousemove=\"if(parent.handler=='menu'&&parent.menuSubSel!="+j+") {parent.setSelect(-3);parent.menuSel="+i+";parent.menuSubSel="+j+";parent.menu_sel();}\" onclick=\"parent.menuSel="+i+";parent.menuSubSel="+j+";parent.menu_play();\"",""])+" style='border:2px solid transparent;margin:2px 0px;width:100%;overflow:hidden;background: inherit;'><img onerror=\"this.onerror=null;this.style.display='none';\" width='"+Math.ceil(ch_height*0.85)+"' height='"+Math.ceil(ch_height*0.7)+"' style='float: left; padding: 2px 4px 0px 0px;' src='"+_img(el["logo_30x30"])+"' /> "+el["title"]+"</li>";
						}
						li+="</ul>";
					}
					var ci=gV(c.menu[i],"logo_30x30");
					if(ci=="hidden"||ci=="none"||ci==""||box_low2||FgetSetting(12)) var logo="";
					else logo="<img onerror=\"this.onerror=null;this.style.display='none';\" width='"+Math.ceil(ch_height*0.85)+"' height='"+Math.ceil(ch_height*0.7)+"' style='float: left; padding: 2px 4px 0px 0px;' src='"+_img(c.menu[i]["logo_30x30"])+"' /> ";
					hmenu+=gV(c.menu[i],"before")+"<div id='menu"+i+"'"+FgetSetting(1,[" onmousemove=\"if(parent.handler=='menu'&&(parent.getSelect()!=-3||parent.menuSel!="+i+")) {console.log('s='+parent.getSelect());console.log('ms='+parent.menuSel);parent.menuSubSel=-2;parent.setSelect(-3);parent.menuSel="+i+";parent.linkOver();}\" onclick=\"if(parent.menuSubSel!=-2) parent.menu_hideSub();else{parent.menuSel="+i+";parent.menu_play();}\"",""])+" style='height:"+Math.ceil(ch_height*0.80-1)+"px;border:2px solid transparent;margin:0px 5px;float:left;font-size:85%;background: inherit;'><div style='overflow:hidden;max-width:"+wi+"px;height:"+Math.ceil(ch_height*0.80-1)+"px;'>"+logo+c.menu[i]["title"]+"</div>"+li+"</div>";
					hmenu+=gV(c.menu[i],"after");
				}
				hmenu+="</div>";
				}
				catch(e){
					console.log(e);
					Main.popUp("Error menu on this site<br>"+e.message, 2000);
				}
			}//zoom:"+Main.GL["zoom"]+"%;
			//$_("site").style.zoom=Main.GL["zoom"]+"%";;height:"+(siteHeight)+"px;width:"+(innerW)+"px;
			console.log(c.defaultStyles());
			statusbar("Load elements: "+c.channels.length);
			var iframe = $_("site");
			iframe = iframe.contentWindow || ( iframe.contentDocument.document || iframe.contentDocument);
			iframe.document.open();
			iframe.document.write("<!DOCTYPE html><html>"+
			"<style>" + 
			c.defaultStyles()+' '+gV(c.global,"css").replace(/(\\|')/g,"").replace(/"/g,'\"')+
			"</style>" +
			"<body id=\"sitebody\" style=\"border:none;margin:0px; padding:0px;zoom:"+Main.GL["zoom"]+"%;\" ontouchmove=\"parent.t_e();\" ontouchend=\"parent.t_e();\">" +
			"<div id=\"scrollsite\" class=\"site\" style=\"height:"+((innerH*100/Main.GL["zoom"])-siteTop).toFixed(0)+"px;\" onscroll=\"parent.scrollSite();\"></div>"+					
			"<div id=\"bbot\" class=\"buttons\"></div>"+
			"</body>"+
			"<script>" +				
			"document.addEventListener(\"keydown\",window.top.keyHandler,false);" +
			"var $=parent.$;" +
			//"var bd=document.getElementsByTagName(\\\"body\\\")[0];" +
		//	"bd.style.width=$(window).width()+\\\"px\\\";"+
			//"bd.style.height=$(window).height()+\\\"px\\\";"+
			//"console.log(\\\"ifr h \\\"+bd.style.height);"+padding-bottom: 43px;
			"</script>" 
			+"</html>");
			iframe.document.close();				
			c.setload=1;
			console.trace();
			onloadtimer=setInterval(function(){
				if($_("scrollsite")!=null&&c.setload&&insetActive==pq.mInset.id){
					c.setload=0;
					buff.cleartop();
					clearInterval(onloadtimer);
					$_inner("scrollsite",hmenu+'<div id="description" class="description"></div> <div id="controlcontent" style="padding-bottom: 43px;float: left;width:100%;margin:0px;text-align:'+((gV(c.global,"align")=="")?"center":gV(c.global,"align"))+';"><div id="content"></div></div>');
					console.log("iframe site create "+$_("content"));
					if(c.mInset.loadPage!=null){
						c.mInset.INC=c.mInset.loadPage.inc;
						c.mInset.page=c.mInset.loadPage;
						c.mInset.isLoading=0;
						delete c.mInset.loadPage;
					}
					else c.mInset.INC=c.inc;
					c.mInset.lastResel="";
					c.renderChannels(getSelect());
					if(!pq.goBack) historySave(c);
							console.log("set returnSelect "+gV(c.global,"returnSelect"));
					if(gV(c.global,"returnSelect")!=="") {
						c.mInset.focused(gV(c.global,"returnSelect"));
						c.global["returnSelect"]="";
					}
					else if(gV(c.global,"defaultSelect")!=="") c.mInset.focused(gV(c.global,"defaultSelect"));
					else if(gV(pq.elCh,"defaultSelect")!=="") c.mInset.focused(gV(pq.elCh,"defaultSelect"));
					else c.mInset.focused(0);
					if(gV(c.global,"returnTop")>0) {
						buff.scrollsitetop(c.global["returnTop"]);
						c.global["returnTop"]="";
					}
					set_times();
					if(Main.GL["rate"]>0) c.get_rates();
					console.log("Time RENDER="+(new Date().getTime() - c.start11));
					if(c.IFRAMES.length==0) c.cancel();
				}
			},80);
				
			
			
		}
		renderInset();
		if(c.mInset.fwhistory.length==0) $_("imgkb3").src=_img("_ST_page_fwd_off.png");
		else  $_("imgkb3").src=_img("_ST_page_fwd.png");
		
	},
	validate: function(s){
		if(s.indexOf("<style>")>=0){
			s=s.replace(/<style.*?>.*?<\/style>/g,'Deprecated $_PL["style"] Use new global tag $_PL["css"] Detail at http://bit.ly/3LLZXnD');
		}
		return s;
	},
	epgAppend: function(b1,b2){
		var c=this;
		var top_t=buff.scrollsitetop()-innerH;	
		var top_b=top_t+(innerH*3);	
		if(!is_start()&&c.is_iptv>2){
			var x1=getSelect()-20;
			var x2=getSelect()+20;
			if(b1!=null) x1=b1;
			if(b2!=null) x2=b2;		
			if(x1<0) x1=0;
			if(x2>c.channels.length) x2=c.channels.length;
			console.log("epgAppend "+x1+"/"+x2);
			for(var i=x1;i<x2;i++){
				if(c.getTypePos(c.channels[i],i)=="list"&&$_("ch"+i)!=null) {
					if(typeof c.channels[i]["epgnow"]!="undefined"){
						var ch_pos = buff.chtop(i);
						if(ch_pos>top_t&&ch_pos<top_b) {
							if(gV(c.channels[i],"display_title")!="") var title=c.channels[i]["display_title"];
							else title=c.channels[i]["title"];
							if(title==""||title==" ") title=gV(c.channels[i],"playlist_url").replace(/^https?:\/\//,"");
							$_inner("titleid"+i,"<div style='width: 40%;  float: left;  text-align: left;  height: "+css_wh(35)+"px;    overflow: hidden;  '>" +//white-space: nowrap;text-overflow: ellipsis;
									""+title+"</div>"+
									"<div style='float:right;width:59%;text-align:left;font-size:"+epg_fs+"px;'><div style='float:left;width:86%;height:"+css_wh(23)+"px; overflow: hidden;'>"+c.channels[i]["epgnow"]["title"]+"</div><div style='float:right;width: 14%;font-size: 90%;'>"+c.channels[i]["epgnow"]["time"]+"</div><br>" +
										"<div style='width:100%;height:"+css_wh(5)+"px;background-color:gray;'>" +
											"<div style='width:"+c.channels[i]["epgnow"]["cur"]+"%;height:5px;background-color:rgb(132, 29, 29);'></div>" +
										"</div>" +
									"</div>");
						}
						else if(ch_pos>top_b) break;					
					}
					
				}
			}
		}
	},
	get_rates:function (){
		var c=this;
		if(typeof rates[c.XML_URL]!="undefined"){
			c.set_rates(rates[c.XML_URL]);
			return;
		}
		var s="";
		for(var i=0;i<c.channels.length;i++){
			if(gV(c.channels[i],"playlist_url").indexOf("http")==0) {
				var k=md5(c.channels[i]["playlist_url"]);
				if(s.indexOf(k)==-1) {
					if(s!="") s+="-";
					s+=k;
				}
			}
		}
		if(s!=""){
			var r2=uHelper.create("directnoheader");	
			r2.hidden=1;
			r2.parse = function (s) {				
				var m=JsonParse(s);
				if(m!=null){
					rates[c.XML_URL]=m;
					c.set_rates(m);
				} 				
			};
			r2.getI("http://browser.appfxml.com/gstatic.php?do=get&u="+s);
		}
		
	},
	set_rates:function (m){
		var c=this;
		var x1=0,x2=9999;
		if(Main.GL["pr"]>0) var backgrOp="background:none #123313;";
		else backgrOp="";
		
		for(var i=0;i<c.channels.length;i++){			
			if(gV(c.channels[i],"playlist_url").indexOf("http")==0&&$_("rat"+i)!=null) {
				var x=md5(c.channels[i]["playlist_url"]);
				if(typeof m[x]!="undefined"){
					c.channels[i]["rates"]=m[x];					
					if(m[x][0]>0||m[x][1]>0) {						
						$_("rat"+i).style.display="block";						
						var proc=Math.ceil(100*(m[x][1]/(m[x][0]+m[x][1])));
						$_inner("rat"+i,"<span style='color:#54d659;padding:1px 2px;font-size:"+css_wh(12)+"px;"+backgrOp+"'>"+proc+"%</span><br><span style='color:#c7c1c1;padding:1px 2px;font-size:"+css_wh(10)+"px;"+backgrOp+"'>"+(m[x][0]+m[x][1])+"</span>");
						
					}
					
				}
			}
		}
	},
	renderIcons: function(n){
		var c=this;
		var top_t=(buff.scrollsitetop()*0.75).toFixed(0);	
		var top_b=(buff.scrollsitetop()+($("#site").height()*2)*1.25).toFixed(0);
		var x1=n-50;
		var x2=n+50;
		if(x1<0) x1=0;
		if(x2>c.channels.length-1) x2=c.channels.length-1;
		console.log("render icons "+c.inc+" to "+x1+"/"+x2);

		for(var i=x1;i<=x2;i++){
			if($_("ch"+i)!=null) {
				if($_("ch"+i).style.display=="none") $_("ch"+i).style.display="";
				if($_("img"+i)!=null){
					var ch_pos = buff.chtop(i);
					//console.log("chpos img "+i+" "+top_t+"<"+ch_pos+" < "+top_b);
					if(ch_pos>=top_t&&ch_pos<top_b) {
						var ds=$_("img"+i).getAttribute('data-src');
						if(ds) {
			        		$_("img"+i).setAttribute('src',ds);
			        		$_("img"+i).setAttribute('data-src',"");
			        	}
			        }
					else if(ch_pos>top_b) {
						console.log("break "+i);
						break;
					}
				}
			}
		}
		
	},
	renderChannels: function(n,mode){
		var c=this,n2=0,x1;
		//c.sPos={};		c.sPosX=0;		c.sPosY=0;		c.CAS=[];	
		//console.log(c.channels);
		if(insetActive!=c.mInset.id) return;
		var top_t=(buff.scrollsitetop()*0.75).toFixed(0);	
		var top_b=(buff.scrollsitetop()+($("#site").height()*2)*1.25).toFixed(0);
		if(n==null) {
			
			for (var i = 0; i < c.channels.length; i++)
			{
				if(buff.chtop(i)>=buff.scrollsitetop()) {
					x1=i;
					break;
				}
			}
			if(x1==null){
				x1=0;
				var x2=c.channels.length;
			}
			else {
				x1-=50;
				x2=x1+100;
			}
		}
		else {
			x1=1*n-50;
			x2=1*n+50;
		}
		if(gV(mode)=="update"){
			if(typeof prev[c.SAVE_XML_URL]!="undefined") prev[c.SAVE_XML_URL]["channels"]=JsonParse(JsonSerialize(c.channels));
		}
		if(c.count!=c.channels.length||gV(mode)=="update"||$_("content")==null||$_("content").innerHTML==''){
			var html="";
			c.upPos();
			for (var i = 0; i < c.channels.length; i++)
			{
				var Ch=c.channels[i];
				Ch["imgsrc"]=Ch["logo_30x30"];
				var dop="";
				if(i<x1||i>x2) {dop=' style="display:none;"'}
				html+=c.renderCh(Ch,i,dop);	
			}
			//console.log(html);
			if(c.deprecated.length) var depr='<div style="font-size:80%;color:gray;">This site '+c.deprecated.join(" and ")+'  Detail at http://bit.ly/3LLZXnD</div>';
			else depr="";
			
			$_inner("content",depr+c.validate(gV(c.global,"before")+html+gV(c.global,"after")));
			c.count=c.channels.length;
			if(n!=null) {
				c.mInset.lastselect=n;
				c.mInset.mark(n,1);
			}
		}

		console.log("render page "+c.inc+" to "+x1+"/"+x2);
		
		
		for (var i = 0; i < c.channels.length; i++)
		{
			if(typeof c.channels[i]=="undefined"){
				console.log("renderChannels undefined "+i);
				console.log(c);
			}
			else if($_("ch"+i)!=null) {
				//if(i>=x1&&i<=x2) $_("ch"+i).style.display="";
				if(i>=x1&&i<=x2){//&& buff.chtop(i)>top_t && buff.chtop(i)<top_b
					$_("ch"+i).style.display="";
					if($_("img"+i)!=null){
						var ds=$_("img"+i).getAttribute('data-src');
						if(ds) {
				        	$_("img"+i).setAttribute('src',ds);
				        	$_("img"+i).setAttribute('data-src',"");
				        }
		
					}
					if(c.channels.length>3&&getSelect()>=0.7*i&&c.canceled&&typeof c.channels[i]["onshow"]=="object"&&c.IFRAMES.length==0){
						console.log("ONSHOW step");
						c.iframeajax=1;
						c.canceled=0;
						c.channels[i]["iframeid"]=i;
						c.channels[i]["iframe"]="0";
						c.channels[i]["iframetype"]="ajax";
						var t=c.channels[i]["onshow"];
						t["iframeid"]=i;
						t["iframe"]="0";
						t["iframetype"]="ajax";
						c.IFRAMES.push(t);
						delete c.channels[i]["onshow"];
						//c.IFRAMES[c.IFRAMES.length-1]["src"]=1;
						//Main.PlayChannel(null, curPage.IFRAMES[curPage.IFRAMES.length-1]);
						if($_("titleid"+i)!=null&&gV(t,"title")!="") $_inner("titleid"+i, gV(t,"title"));
						if($_("img"+i)!=null&&gV(t,"logo_30x30")!="") $_("img"+i).src=gV(t,"logo_30x30");
					}
				}
				//else $_("ch"+i).style.display="none";
			}
		}		

		c.epgAppend(x1,x2);
		//console.trace();
		console.log("mode="+mode+" c.IFRAMES.length"+c.IFRAMES.length);
		if(c.iframeajax||(!c.canceled&&mode!="focused")) {
			var olu="";
			if(!c.iframeajax) c.mInset.focused();
			c.iframeajax=0;
			if(c.IFRAMES.length){
				for(var i in c.IFRAMES){
					if(typeof c.IFRAMES[i]["src"]=="undefined"){
						if(olu.indexOf("--"+c.IFRAMES[i]["playlist_url"]+"--")>=0) continue;
						console.log("OPEN IFR="+i+" /"+c.IFRAMES[i]["playlist_url"]);
						c.IFRAMES[i]["src"]=1;
						for(var j in c.channels){
							if(c.channels[j]["iframeid"]==c.IFRAMES[i]["iframeid"]) {
								if($_("img"+j)!=null) $_("img"+j).src="http://"+server2+"/ForkPlayer2.5/img/b/loading.gif";
								break;
							}						
						}
						var tmp={}
						$_inner("navinfo2",(++c.IFRAMES_INSERT)+"/"+c.IFRAMES.length);
						if(timestamp>0)	c.mInset.navigate(c.IFRAMES[i]);
						else setTimeout(function(){if(1) c.mInset.navigate(c.IFRAMES[i]);},1600);						
						return;
					}
					olu+="--"+c.IFRAMES[i]["playlist_url"]+"--";			
				}
				c.IFRAMES=[];
				for (var i in c.channels){
					c.channels[i]["iframe"]="";
					c.channels[i]["iframeid"]="";
				}
				c.cancel();
			}
		}
	},
	getSubI: function(x,ch){
		var c=this;
		console.log(ch);
		if(x.length==1) return ch[x[0]]["submenu"];
		else {
			ch=ch[x.shift()]["submenu"];
			return c.getSubI(x,ch);
		}
	},
	toChannels: function(pq){
		var c=this;
		c.reallinks=0;
		if(c.canceled) {
			console.log("canceled to");
			return;
		}
		c.mInset=pq.mInset;
		console.log(pq);
		if(!c.IS_IFRAME){				
			if(c.handlerData(pq)) {
				return;
			}
		}
		if(c.canceled) {
			console.log("canceled o2");
			return;
		}
		
		if(pq.data["channels"]==null) {

			console.log("404/");
		}

		
		try{
			console.log('data["channels"][0]["title"]='+pq.data["channels"][0]["title"]);
			if(pq.data["channels"][0]["title"].match(/(Нет данных|Здесь пусто)/)) {
				console.log("send fail stat");
				c.ERR=0;
			}
		}
		catch(e){
			if(c.IS_IFRAME) {
				if(gV(pq.elCh,"iframetype")!="ajax") pq.data["channels"]=[{"title":"Ничего не найдено!"}];
			}
		}
		
		console.log("toChannels "+c.XML_URL);
		var dm=c.XML_URL.match("^https?://(www\.|m\.)?(.*?)(:|\\?|/|#|$)");
		if(dm!=null) dm=dm[2];
		else dm="localhost";
		console.log(dm);
		c.XML_DOMAIN=dm;
		prev[c.SAVE_XML_URL.split("#submenu")[0].split("#group=")[0]]=JsonParse(JsonSerialize(pq.data));
		if(c.XML_URL.indexOf("#submenu")>0){
			var x=c.XML_URL.split("#submenu");
			x.shift();
			console.log(x);
			var ch=c.getSubI(x,pq.data["channels"]);
			console.log(ch);
			pq.data["channels"]=JsonParse(JsonSerialize(ch));
			pq.data["title"]="";
			pq.data["navigate"]="";			
		}
		
		console.log(pq);
		var m=c.XML_URL.match(/#.*?catchup=(.*?)(&|$|#)/);
		if(m!=null) c.global["catchup"]=m[1];
		var m=c.XML_URL.match(/#.*?catchup-days=(.*?)(&|$|#)/); 
		if(m!=null) c.global["catchup_days"]=m[1];
		c.deprecated=[];
		var alltags=[];
		if(gV(pq.data,"is_iptv").toString().match(/true|1/i) ) c.is_iptv=10;
		else if(gV(pq.data,"is_iptv").toString().match(/false|0/i) ) c.is_iptv=-1;
		for(var i in pq.data) {
			console.log(i);
			if(i.indexOf("all_")==0) alltags[i.substr(4)]=pq.data[i];
		}
		if(typeof pq.data["style"]=="object"&&gV(pq.data,"css")=="") c.deprecated.push('use deprecated $_PL["style"] Please use new global tag $_PL["css"]');
		
		
		
		if(gV(pq.data,"css").match(/important/)){
			c.deprecated.push('use illegal !important tags in $_PL["css"] Please delete It`s');		
			pq.data["css"]=pq.data["css"].replace(/!.*?important/g,"important");
		}
		
		for(var i in pq.data){
			var v=pq.data[i];
			if(i=="background_image"&&v!="") c.global["background-image"]=v;
			else if(i=="menu"){
				for(var j in v){
					if(gV(v[j],"playlist_url").indexOf("AddSearch(")==0&&exingl(gV(v[j],"playlist_url"))){ }
					else if(gV(v[j],"playlist_url").indexOf("AddFavorite(")==0&&exinfav(gV(v[j],"playlist_url"))){ }
					else c.menu.push(v[j]);
				}
			}
			else if(i=="channels"){
				console.log(alltags);
				_.each(v,function(w){
					var ttl=gV(w,"title");
					for(var k in alltags) {
						console.log(k);
						if(gV(w,k)=="") w[k]=alltags[k];
						else {
							w[k]=w[k].replace("all_"+k,alltags[k]);
							//console.log("all_"+k+"-"+alltags[k]);
							//console.log(w[k]);
						}
					}
					if(typeof w["br"]!="undefined"){
						console.log("set br"+j);
						c.br=1;
					}
					if(w["coordination"]) {
						c.hascoords=1;
					}
					if(gV(w,"position")!="") c.is_html=1;
					if(gV(w,"iframe")!=""){
						w["iframelogo"]=gV(w,"logo_30x30");	
						if(c.IS_IFRAME){
							w["iframeid"]=pq.elCh["iframeid"]+"-"+c.channels.length;
							c.mInset.page.IFRAMES.push(w);
						}
						else{
							w["iframeid"]=c.channels.length;
							c.IFRAMES.push(w);
						}					
					}
					w["stream_url"]=gV(w,"stream_url");
					if(gV(w,"search_on")==""&&
							((gV(w,"playlist_url")+gV(w,"stream_url")).match(/^(http|udp)/)||gV(w,"parser").match(/^(http)/)) ) c.reallinks++;
					
					if(gV(w,"playlist_url").indexOf("payd_")==0){
						c.input[w["playlist_url"].substr(5)]=gV(w,"value");
					}
						
					if(w["stream_url"]!=""){
						if(w["stream_url"].match(/\.(m3u|xml|txt)$/i)) {
							w["playlist_url"]=w["stream_url"];
							w["stream_url"]="";
						}
						else if(!is_start(c.XML_URL)&&c.is_iptv>=0&&c.is_iptv<4){
							if(w["jtvname"]) c.is_iptv++;
							if(ttl.length<27) {
								if(typeof JtvC[ttl.toLowerCase()]!="undefined"||typeof JtvE[ttl.toLowerCase()]!="undefined"){
									console.log("is_iptv++ is_epg "+ttl);
									c.is_iptv++;
								}	
								else if(ttl.match(/^(discovery|россия|СТС|тнт| канал|канал |brazzers tv|hustler |Amedia|Пиксель|Nickelodeon|ПлюсПлюс|Карусель|Малятко|Boomerang|Охота и рыбалка|Матч|CBS|Bridge|MTV |Music Box|CNN|LifeNews|Russia Today|TV |TV-)/i)) {console.log("is_iptv++ "+ttl);c.is_iptv++;}
								else if(ttl.match(/ tv( |$)/i)) {
									console.log("is_iptv2++ "+ttl);
									c.is_iptv++;
								}
							}
						}
							
					}
					if(gV(w,"group")!=="") {
						var k=w["group"].split(";");
						for(var jk=0;jk<k.length;jk++) {
							if(!in_array(k[jk],c.group)) c.group.push(k[jk]);
						}
					}
					if(gV(w,"location")>0){
						console.log(w);
						if(typeof pq.mInset.page!="undefined") {
							if(typeof prev[pq.mInset.page.SAVE_XML_URL]!="undefined") prev[pq.mInset.page.SAVE_XML_URL]["cacheinfo"]="nocache";
						}
						if(w["location"]==2) {}
						c.haslocation=1;
						return pq.mInset.navigate(w);
					}
					if(Main.GL["adult"]==0&&c.XML_URL.match(/^(http|about:blank|submenu)/)&&
							(gV(w,"group").match(/взрослы/i)||is_xxx(gV(w,"group"))||is_xxx(gV(w,"infolink"))||is_xxx(gV(w,"title"))||is_xxx(gV(w,"playlist_url"))||is_xxx(gV(w,"stream_url")))
									){
							if(c.XML_URL.match(/^about:blank/)) return;
							w["title"]="This content hidden in your settings!";
							w["description"]="This content hidden in your settings!";
							w["logo_30x30"]="http://staticdata.appfxml.com/staticfiles/fimg/sensitive.png";
							w["stream_url"]="";
							w["infolink"]="";
							w["playlist_url"]="cmd:info(Adult content hidden in your settings!);";						
						console.log("is_adult hide "+ttl);
					}
					if(gV(w,"playlist_url").indexOf("AddSearch(")==0&&exingl(gV(w,"playlist_url"))){ }
					else if(gV(w,"playlist_url").indexOf("AddFavorite(")==0&&exinfav(gV(w,"playlist_url"))){ }					
					else c.channels.push(w);
				})
			}
			else if(i=="typeList"&&v!="") c.typeList=v;
			else c.global[i]=v;
		}
		if(c.haslocation) return;
		if(c.hascoords)	c.deprecated.push('use deprecated $_CH["coordination"] Please use new channel tag $_CH["br"]=1 for new line');
		
		
		if(gV(c.global,"next_page_url")!=""){
			console.log(c);
			console.log(pq);
			var x={"logo_30x30":_img("_ST_right.png"),"title":"Next page","playlist_url":gV(c.global,"next_page_url"),"onshow":{"logo_30x30":_img("_ST_loading.gif"),"title":"Load next page...","playlist_url":gV(c.global,"next_page_url"),"iframeid":c.channels.length,"iframe":0,"iframetype":"ajax"}};		
			if(c.IS_IFRAME&&gV(pq.elCh,"iframetype")!="ajax") x.onshow=null;
			c.channels.push(x);
			c.global["next_page_url"]="";
		}
		if(pq.tosource){
			c.mInset.navigate("view-source:"+c.XML_URL);
			pq.tosource=0;
			return;
		}
		if(c.IS_IFRAME&&c.channels.length>0){
			//console.log(c.channels);return;
			console.log("ISIFR id ("+c.inc+") page id "+c.mInset.page.inc);
			console.log("ISIFR ADD TO ("+c.mInset.page.channels.length+")");
			console.log(pq);
			var xp=pq.elCh["iframe"].split(",");
			if(xp.length>1) c.IFRAMES_INSERT=parseInt(xp[1]);
			
			for(var i in c.mInset.page.channels){
				
				if(c.mInset.page.channels[i]["iframeid"]==pq.elCh["iframeid"]) {
					if(isNaN(c.IFRAMES_INSERT)||c.IFRAMES_INSERT<1) c.IFRAMES_INSERT=i;
					var x=c.mInset.page.channels.splice(i,1);
					var jpush=0;
					for(var j=0;j<c.channels.length;j++){
						if(gV(c.global,"startcontent")>0) {
							if(j<c.global["startcontent"]) continue;
						}
						if(gV(c.global,"endcontent")!=""&&gV(c.global,"endcontent")>=0) {
							if(j>c.global["endcontent"]) continue;
						}
						console.log(c.channels[j]);
						if(gV(pq.elCh,"iframetype")=="ajax"){
							
						}
						else{
							if(c.channels[j]["stream_url"]==""&&c.channels[j]["playlist_url"]=="") continue;
							if(gV(pq.elCh,"excludetitlematch")!="") {
								 if(c.channels[j]["title"].match(new RegExp(gV(pq.elCh,"excludetitlematch"),"ig"))) continue;
							}
							else if(c.channels[j]["title"].match(/(не найдено|здесь пусто|следующая стр|нет результатов)/i)) continue;
							if(pq.elCh["logo_30x30"].match(/^(http|_)/)) c.channels[j]["logo_30x30"]=pq.elCh["iframelogo"];//c.channels[i]["logo_30x30"];//curPage.curCh["logo_30x30"];
							c.channels[j]["position"]=gV(pq.elCh,"position");
							if(gV(pq.elCh,"position")==""&&c.mInset.page.global["typeList"]!="start"){
								c.channels[j]["before"]=c.channels[j]["after"]="";
							}
							if(gV(c.channels[j],"iframe")!="") c.channels[j]["iframe"]=pq.elCh["iframe"];
							console.log("curPage.IFRAMES_INSERT="+c.IFRAMES_INSERT);
						}
						c.channels[j]["sourceurl"]=c.XML_URL;
						if(x!=null){
							if(gV(x,"br")) c.channels[j]["br"]=gV(x,"br");
							x=null;
						}
						if(isNaN(xp[0])||xp[0]<1||xp[0]>jpush||gV(c.channels[j],"iframe")!="") {
							c.mInset.page.channels.splice(c.IFRAMES_INSERT++,0,c.channels[j]);
							jpush++;
						}
						else c.mInset.page.channels.push(c.channels[j]);
					}
					break;
				}
			}
		}
		if(c.XML_URL=="cmdEpg") c.is_iptv=3;
		if(c.is_iptv>2){
			if(gV(c.global,"url_tvg")!="") {
				loadxmltv(gV(c.global,"url_tvg"),c);			
				
				etst=setTimeout(function(){
					epg_nc(c);
				},3000);
			}
			else epg_nc(c);
			if(Main.GL["sortiptv"]>0&&c.XML_URL.indexOf("http")==0) c.channels.sort(function(a,b){
				var str1=a["title"];
				var str2=b["title"];	
				if(Main.GL["sortiptv"]==2){
				    if(str1.charCodeAt(0)<256&&str1.charCodeAt(0)>57) str1="яя"+str1;
				    if(str2.charCodeAt(0)<256&&str2.charCodeAt(0)>57) str2="яя"+str2;
				}
				try{
					var rx = /([^\d]+|\d+)/ig;
				    var str1split = str1.match( rx );
				    var str2split = str2.match( rx );
				    for(var i=0, l=Math.min(str1split.length, str2split.length); i < l; i++) {
				        var s1 = str1split[i], 
				            s2 = str2split[i];
				        if (s1 === s2) continue;
				        if (isNaN(+s1) || isNaN(+s2)){
				        	//
				        	
				            return s1 > s2 ? 1 : -1;
				        }
				        else
				            return +s1 - s2;		
				    }
				}
				catch(e){console.log(e);return 0;}
			    return 0;
			});
			if(Main.GL['sortiptv']==3){
				for (var index = 0; index < c.channels.length; index++)
				{
					c.channels[index]["origsel"]=index;
				}
				c.ordchannels=JsonParse(JsonSerialize(c.channels));
				try{
					c.channels=reordered(c.channels);
				}
				catch(e){
					console.log(e);
					Main.inf("Error sorting channels: "+e.message,2000);
				}
			}
		}
		
		if(c.IS_IFRAME){
			c.mInset.page.renderChannels(getSelect(),"update");
			c.cancel();
		}
		else{
			if(gV(c.global,"icon")=="") c.global["icon"]=pq.elCh["logo_30x30"];
			if(gV(c.global,"title")=="") c.global["title"]=pq.elCh["title"];
			if(c.group.length>0){
				c.group.unshift("_FPALL_");
				c.origchannels=JsonParse(JsonSerialize(c.channels));
				c.listGroup();
			}
			if(!pq.goBack){
				console.log("SAVE TO HIST"+c.XML_URL);
				if(pq.mInset.get("url")==c.XML_URL) {
					console.log(pq.mInset.history);
					pq.mInset.put("img",c.global["icon"]);
					pq.mInset.put("title",c.global["title"]);				
				}
				else {
					if(pq.mInset.get("url").indexOf("#group=")>0&&pq.mInset.get("url").split("#group")[0]==c.SAVE_XML_URL.split("#group")[0]){
						pq.mInset.put("title",c.global["title"]);
						pq.mInset.put("url",c.SAVE_XML_URL);
					}
					else{
						pq.mInset.put("s",pq.elCh["index"]);
						pq.mInset.put("top",gV(pq,"top"));
						var x={"url":c.SAVE_XML_URL,"img":c.global["icon"],"title":c.global["title"]};
						if(gV(pq.elCh,"local")!=="") x["l"]=pq.elCh["local"];
						if(gV(pq.origelCh,"parser")!=="") x["p"]=pq.origelCh["parser"];
						if(gV(pq.origelCh,"parser2")!=="") x["p2"]=pq.origelCh["parser2"];
						if(gV(pq.origelCh,"mb_parser")!=="") x["mp"]=pq.origelCh["mb_parser"];
						pq.mInset.history.push(x);					
					}
					pq.mInset.save();
					
				}
				
				if(typeof pq.elCh["search"]=="object"||(c.SEARCH_TEMPL.indexOf("%s")>0&&gV(pq.inputed,"text")!=""&&gV(pq.elCh,"title").match(/(поиск|search|искать|найти|пошук)/i)&&!is_local(c.XML_URL))){
					console.log("SAVE TO Search "+c.SEARCH_TEMPL);
					if(c.IFRAMES.length) var p="iframe";
					else p="site";
					title=pq.elCh["title"];
					img=pq.elCh["logo_30x30"];
					var x=pq.mInset.get(null,-2);
					if(x!=null) if(!is_start(x["url"])) {
						if(x["title"].length<15) title=x["title"]+" "+title;
						img=gV(x,"img");
					}
					if(typeof pq.elCh["search"]=="object"){
						if(gV(pq.elCh["search"],"title")!="") title=gV(pq.elCh["search"],"title");
						if(gV(pq.elCh["search"],"icon")!="") img=gV(pq.elCh["search"],"icon");
						if(gV(pq.elCh["search"],"playlist_url")!="") c.SEARCH_TEMPL=gV(pq.elCh["search"],"playlist_url");
					}
					c.addToSearchHist(c.SEARCH_TEMPL, p, title, img, pq);
					
				}
			}
			margin=0;
			c.renderPage(pq);
		}		
		c.sendStat(-1,pq);	
		
	},
	openUrl: function(pq,xml_url){
		var c=this;
		if(xml_url.match(/^(\/|usb:\/\/)/)) {
			pq.elCh["local"]="direct";
			c.xhr = uHelper.create("directnoheader");
		}
		else c.xhr = uHelper.create("direct|rf|xml");
		c.xhr.ua=navigator.userAgent;
		c.xhr.parse=function(s){
			console.log("res go");
			console.log(s);
			statusbar("off");
			clearTimeout(c.tTimer);
			if(c.canceled) {
				console.log("canceled res o");
				return;
			}
			pq.source=s;
			c.oncomplete(pq);
		}

		if(xml_url=="http://cloudflare.appfxml.com/browseraccount/?do=fexport#POSTs=userdata"){
			if(user!=null){
				var g="";
				for(var i in allfs){
					var s=Main.readFile(allfs[i]);
					g+=s+"[-..-]";
				}
				xml_url=xml_url.replace("userdata",mB64.encrypt(g))+"&rev=4";
			}
			else {	
				c.cancel();
				Main.inf("Need login!",1500);
			}
		}
		
		var ref=gV(pq.mInset.page,"XML_URL");
		if(ref==xml_url||ref.indexOf("http")!=0) ref="";
		console.log("go "+xml_url);
		console.log("ref "+ref);
		statusbar(xml_url,"link");
		if(gV(pq.elCh,"timeout")>0) c.xhr.atime=pq.elCh["timeout"]*1000;
		
		if(xml_url.indexOf("=postmd5")>0){
			if(xml_url.indexOf("#POST")>0) xml_url+="&"+"postmd5="+encodeURIComponent(pq.elCh["postmd5"]);
			else xml_url+="#POSTpostmd5="+encodeURIComponent(pq.elCh["postmd5"]);
		}
		c.URL_REQUEST=xml_url;
		if(xml_url.indexOf("#POST")>0){			
			c.xhr.postdata=xml_url.split("#POST")[1];
			xml_url=xml_url.split("#POST")[0];
		}
		if(!is_local(xml_url)&&Main.GL["headers"]>0&&ref!=""){
			if(platform=="sams"&&!box_low2) c.xhr.addheaders["Save-Data"]=ref;
			else c.xhr.addheaders["Accept"]=ref;
		}
		
		if(pq.elCh["local"]!="direct"&&!xml_url.match(/(pastebin\.com)/)) {
			xml_url=addident(xml_url);
			if(pq.refresh&&xml_url.indexOf("&refresh=true")==-1){
				pq.refresh=false;
				xml_url+="&refresh=true";
			}
			xml_url=xml_url.replace(/#submenu\d+$/,"");
		}
		console.log("openUrl "+xml_url+" isifr "+c.IS_IFRAME+" c.parentURL "+c.parentURL+" p: "+c.xhr.postdata);
		
		c.xhr.get(xml_url);
		
		
		if( (c.parentURL.indexOf("searchEngines|")==0 
				|| (xml_url.match(/(lnka\.ru|fxmlparsers\.ru|fxmlparsers\.in\.net)\//)&&xml_url.indexOf("search")==-1)) 
				&&timestamp<=0){
			if(is_xxx()||is_xxx(xml_url)){}
			else if(user==null) var mes="<span style='float: left;margin: 4px;background-color: #b5bdc3; font-size: 23px;text-align: left;border-radius: 5px;    padding: 0px 7px 5px 7px;'>x</span>Войдите в свой Профиль, это поможет не потерять ваши данные!";
			else if(timestamp>-4&&mmes<15000) {
				mes="От: cloudflare.appfxml.com<br><span style='text-align: left;color:orange'>_FPDonate to browser development in Profile_!</span>";
				mmes++;
			}
			else mes="";
			if(mes!=""){
				console.log("settimer hint");
				c.tTimer=setTimeout(function(){
					hint(mes,"kb6");
				},200);
			}
		}
		
	},
	sendStat: function(m,pq){
		var c=this;
		if(box_low2) return;
		if(m==-1){
			if(seSt.length){
				console.log(seSt);
				clearTimeout(stSend);
				stSend=setTimeout(function(){
					uHelper.create("directnoheader").hid().getI("http://browser.appfxml.com/gstatic.php?id=spiderSearches&ver=12&#POSTs="+encodeURIComponent(JsonSerialize(seSt)));
					seSt=[];
				},25000);
				
			}
			if(!c.sendedstat){
				if(pq.elCh["type"]=="enterurl"){
					hint('<img style="float: left;						    margin: 2px 6px 0px 0px;				    width: 25px;				    height: 25px;				    background: #9e9e9e;" src="http://staticdata.appfxml.com/staticfiles/fimg/page_fav_off_white.png">' +
							"Добавьте этот сайт в закладки или Стартовое меню, чтоб не потерять его!","kb5");
					uHelper.create("directnoheader").hid().getI("http://browser.appfxml.com/gstatic.php?id=spiderStat&m="+((c.channels.length&&c.ERR==null)?"c":"f")+"&ver=3#POSTs="+encodeURIComponent(c.XML_URL)+"&img="+encodeURIComponent(c.icon));
				}
				else if(c.ERR==404||c.channels.length==0){
					uHelper.create("directnoheader").hid().getI("http://browser.appfxml.com/gstatic.php?id=spiderStat&m=e&ver=3#POSTs="+encodeURIComponent(c.XML_URL)+"&parent="+encodeURIComponent(c.parentURL)+"&img="+encodeURIComponent(c.icon));
				}
			}
			c.sendedstat=1;
		}
		else if(!c.sendedstat2){
			var n=0,u="",t="";
			for(var i=oInset[insetActive].history.length-1;i>-1;i--){
				if(oInset[insetActive].history[i]["url"].indexOf("about")==0) {
					n=i;
					break;
				}
			}
			console.log("-----INFO-----");
			var sp=[],sendsp=0,is_x=0;;
			if(m==0) sendsp=-2;
			for(i=n+1;i<oInset[insetActive].history.length;i++){
				if(u!="") u+="-";if(t!="") t+="-|-";
				var ur=oInset[insetActive].history[i]["url"].replace(/http.*?\/treeview/,"http://remotefork/treeview");		
				u+=md5(ur);
				t+=oInset[insetActive].history[i]["title"];	
				var ks=oInset[insetActive].history[i];
				//console.log(ks);||is_xxx(ks["url"]);
				if(sendsp==0) sendsp=1;
				if(ks["url"].indexOf("http")!=0||(is_local(ks["url"])&&Main.GL["remote"]&&Main.GL["remoteactive"])) {sendsp=-1;continue;}
				if(is_xxx(ks["url"])) is_x=1;
				var tim=ks["img"];
				if(ks["url"].match(/(#submenu|no_save)/)) continue;
				else if(ks["url"].indexOf("alexkdpulg.php?list=")>0)	var tu=unescape(ks["url"].split("?list=")[1]);
				else if(ks["url"].indexOf("alexkdpulg.php")>0) {sendsp=-1;continue;}
				else tu=ks["url"];
				if(tu.lastIndexOf("?")==tu.length-1) tu=tu.substr(0,tu.length-1);
				tu=tu.replace(/[\?&#](iu=|bc=true|box_mac=).*/,"");
				var ttl=fp(ks["title"]);
				var tmp={"url":tu,
						"title":ttl,
						"img":tim};
				if(tmp["url"].length<120) sp.push(tmp);
			}
			console.log(sp);
			
			console.log(oInset[insetActive].history[i-1]["url"]);
			if(tp>0.15) {
				console.log("-----пропуск "+tp+"-----");
				return;
			}
			if(ttmac) Main.popUp("Send SendSP="+sendsp, 1500);			

			if(sendsp==1&&m==1) uHelper.create("directnoheader").hid().getI("http://browser.appfxml.com/gstatic.php?id=add3#POSTs="+encodeURIComponent(JsonSerialize(sp)));
			else {console.log("FALSE SEND sPIDER STAT "+sendsp);}
			var tp=Math.random();

			uHelper.create("directnoheader").hid().getI("http://browser.appfxml.com/gstatic.php#POSTu="+u+"&m="+m+"&t="+encodeURIComponent(t));	
			c.sendedstat2=1;
		}
	},
	toSource: function(pq){
		var c=this;
		console.log("toSource ");
		var u=c.XML_URL;
		var source=gV(c.mInset.page,"source");
		if(source=="") {
			var d=c.mInset.page.global;
			d["channels"]=c.mInset.page.channels;
			source=JsonSerialize(d);
		}
		if(u.indexOf("no_save")>0) u=u.substring(0, Math.ceil(u.length-u.length/2.5));
		var r = /\\u([\d\w]{4})/gi;
		var style={"width":"98%","height":"100%","left":css_w(10)+"px",
			"top":css_wh(10)+"px","textAlign":"left"};
		pq.data={};
		pq.data["before"]="<textarea id='scrolltextarea' style='overflow-y:scroll;width:100%;background-color:#eeeeee;color:black;height:610px;'>"+source.replace(/no_save/g,"").replace(r, function (match, grp) {return String.fromCharCode(parseInt(grp, 16)); } )+"</textarea>";
		c.toChannels(pq);
	},
	listGroup: function(sel){
		var c=this;

		var t=c.XML_URL.split("#group=");
		if(sel==null){
			var submenu=[];
			for(var i=0;i<c.group.length;i++){
				var el={"title":"<span style='color:white;'>"+c.group[i]+"</span>","playlist_url":"group="+i};
				if(c.menu.length<9)	c.menu.push(el);
				else submenu.push(el);
			}
			if(submenu.length) c.menu.push({"title":"<span style='color:white;'>...</span>","playlist_url":"submenu","submenu":submenu});
			if(t.length>1) c.listGroup(t[1]);
		}
		else{
			if(sel<0) sel=c.group.length-1;
			else if(sel>c.group.length-1) sel=0;
			
			chGroupSel=sel;
			for(var i=0;i<c.menu.length;i++){
				if(c.menu[i]["playlist_url"].indexOf("group=")==0){
					if(c.menu[i]["playlist_url"].split("group=")[1]==sel) c.menu[i]["title"]=c.menu[i]["title"].replace(/color:.*?;/,"color:black;");
					else c.menu[i]["title"]=c.menu[i]["title"].replace(/color:.*?;/,"color:white;");
				}
			}
			if(chGroupSel==0) {
				c.channels=c.origchannels;
			}
			else{
				c.channels=[];
				for(var i=0;i<c.origchannels.length;i++){
					var z=c.origchannels[i]["group"].split(";");
					for(var j=0;j<z.length;j++){
						if(z[j]==c.group[chGroupSel]){
							c.channels.push(c.origchannels[i]);
							break;
						}
					}
				}
			}
			oInset[insetActive].focused(0);		
		}
	},
	openCh: function(pq){
		var c=this;
		mInset=pq.mInset;
		console.log("openCh "+pq.mode+" rek_url="+rek_url);
		if(mInset==null) mInset=oInset[insetActive];
		c.mInset=mInset;
		//console.log(curPage.channels);
		modeGroup=false;
		if(handler=="move"||(handler=="player"&&rek_url!="")) return;

		if($_("MenuCh").style.display=="block") {
			Menu=[];
			$_inner("MenuCh","");
			$_("MenuCh").style.display="none";
			handler="menu";
		}

		if(pq.inputed||$_("vk").style.display!="none") {
			if(gV(pq.elCh,"filter")!="answer") VK.close(1);
		}
		chGroupSel=0;

		if(dns_num>0){
			clearTimeout(timerParse);
			dns_num=0;
			is_loadpage(-1);
			Main.inf("Прервано!", 800);
			return;
		}
		console.log(pq.elCh);
		console.log(c.toTags(pq.elCh,pltags));
		elCh=JsonParse(JsonSerialize(c.toTags(pq.elCh,pltags)));
		console.log(elCh);
		console.trace();
		elGlobal=c.toTags(pq.elGlobal,pltags);
		
		if(gV(elCh,"onclick")!=""){
			if(elCh["onclick"]=="autouserexport()") {		
				autoexport("user");
				setTimeout(function(){
					elCh["onclick"]="";
					pq.elCh=elCh;
					c.openCh(pq);
					},3000);
				return;
			}
		}
		c.parentCh=JsonParse(JsonSerialize(elCh));
		if(!c.IS_IFRAME) Main.lastSearch="";

		
		rek_mode=null;
		if(elCh["playlist_url"].indexOf("group=")==0&&typeof c.mInset.page!="undefined"){
			var g=elCh["playlist_url"].substr(6);
			var gu=c.mInset.page.SAVE_XML_URL.split("#group")[0];
			if(typeof prev[gu]!="undefined"){
				c.XML_URL=c.SAVE_XML_URL=gu+"#group="+g;
				pq.data=prev[gu];						
				c.toChannels(pq);
				return;			
			}
		}
		if(elCh["stream_url"].match(/\.torrent$/)&&elCh["stream_url"].indexOf("torrent://")!=0){
			elCh["playlist_url"]="torrent://"+elCh["stream_url"];
			elCh["stream_url"]= "";
		}
		if( elCh["stream_url"].match(/^(torrent|magnet:)/) ) {
			elCh["playlist_url"]= elCh["stream_url"];
			elCh["stream_url"]= "";
		}

		var ar=["playlist_url","stream_url","parser","parser2","mb_parser"];
		for(elem in ar) elCh[ar[elem]]=trylink(gV(elCh,ar[elem]));
		ar=["parser","parser2","mb_parser"];
		for(tag in ar){
			if(gV(elCh,ar[tag])!=""){
				console.log(elCh[ar[tag]]);
				var params={"ch":elCh,"pq":pq,"tag":ar[tag]};
				params.callback=function(a_pq){
					console.log("unparse callback");
					console.log(a_pq);
					c.openCh(a_pq);
				}
				return c.unparse(params);
			}
		}
		console.log(oInset[insetActive].select);

		
		if(c.preOpen(pq)) {
			console.log(pq);
			is_loadpage(0);
			return;
		}
		
		
			
		
		console.log("GO: "+elCh["playlist_url"]+"/"+elCh["stream_url"]);
		
		if(elCh["playlist_url"].indexOf("cmd:")==0) {
			c.handlerData({"data":{"cmd":elCh["playlist_url"].substr(4)}},mInset.XML_URL);	
			return c.cancel();			
		}

		c.SEARCH_TEMPL="";
		if(elCh["stream_url"]+elCh["playlist_url"].indexOf("SearchName")==0){
			
		}
		else if(elCh["playlist_url"]!= "" && elCh["stream_url"]==""){
			if(elCh["playlist_url"].indexOf("view-source:")==0){
				if(typeof prev[elCh["playlist_url"]] == "undefined"){
					if(elCh["playlist_url"].substr(12)==c.parentURL){
						return c.toSource(pq);
					}
					else {
						elCh["playlist_url"]=elCh["playlist_url"].substr(12);
						pq.tosource=1;
					}
				}
				else pq.tosource=1;
			}
			pl_serv=0;
			pl_count=1;
			while(gV(elCh,"playlist_url"+(1+pl_count))!="") pl_count++;
			if(app_cors&&elCh["playlist_url"].indexOf("alexkdpulg.php?list=")>0){
				elCh["playlist_url"]=decodeURIComponent(elCh["playlist_url"].split("?list=")[1]);
			}
			if(this.xhr!=null){
				delete this.xhr;
			}
			else{
				var xml_url=elCh["playlist_url"];
				console.log(xml_url);
				if(pq.inputed) {
					if(xml_url.indexOf("{search}")!=-1) {
						c.SEARCH_TEMPL=xml_url.replace("{search}","%s");
						xml_url=xml_url.replace("{search}",encodeURIComponent(pq.inputed.text));
					}
					else {
						c.SEARCH_TEMPL=sU(xml_url,"search=%s");
						xml_url=sU(xml_url,"search="+encodeURIComponent(pq.inputed.text));
					}
					c.SAVE_XML_URL=xml_url;
				}
				c.XML_URL=xml_url;
				var data=0;
				if(xml_url.indexOf("about:")===0){
					data=getVars(xml_url,pq);
				}	
				else if(xml_url.match(/^(zakladki|bookmarks)/)){
					data=xhr_bookmark(xml_url);
				}
				
				if(data!==0){
					if(data==null){
						if(xml_url.match(/^(zakladki|bookmarks)/)) Main.inf("_FPZdesPusto_!",1000);
						return c.cancel();
					}
					else{
						console.log(data);
						pq.data=data;
						c.toChannels(pq);
						statusbar("off");
					}
				}
				else if(xml_url.indexOf("alert(")==0||xml_url.indexOf("javascript:alert(")==0){
					confirmed.create(xml_url.match(/alert\((.*)\)/)[1],c.mInset.page.XML_DOMAIN,"OK");					
				}
				else if(xml_url.indexOf("#archive|")>0){
					console.log("URLDATA #archive");
					c.XML_URL=c.SAVE_XML_URL=xml_url;
					var mc=xml_url.split("#archive|");
					var d=mc[1].split("|");
					var ch=[];
					pq.mInset.put("s",getSelect());
					pq.mInset.put("top",gV(pq,"top"));
					if(d[1]=="") {
						Main.inf("Нету телепрограммы! Запустите канал и перематывайте вручную",1800);
						return;
					}
					else{
						if(d[1].indexOf("xmltv-")==0) {
							if(typeof(JtvSRC)=="undefined") JtvSRC={};
							JtvSRC[md5(mc[0]).substr(0,7)]=mc[0];
							var u="http://exec4.remotecurl.ru/curl/epg.php?do=xmltv&cmd=epg&src="+encodeURIComponent(JsonSerialize(JtvSRC))+"&mode=full&get="+d[1]+"&start="+d[2];
						}
						else u="http://85.17.30.89/common/sip.php?do=full&get="+encodeURIComponent(d[1])+"&start="+d[2];
						xhrt = new XMLHttpRequest();
						ch["description"]+="<center><img id='bloading' src='"+_img("_ST_b_loading.gif")+"' width=15 /></center>";
						if(handler!="vk") $_inner("description",ch["description"]);
						xhrt.onreadystatechange = function () {
							if (xhrt.readyState == 4){
								is_loadpage(0);
								if(c.canceled) {
									console.log("canceled xht");
									return;
								}
								var ch=[];									
						
								console.log("parsearchive "+xhrt.responseText);
								var m=JsonParse(xhrt.responseText);
								console.log(m);
								if(m!=null){
									if(typeof m[d[1]]=="object"){										
										nj="";
										while(typeof m[d[1]]["title"+nj] !="undefined"){
											var au=mc[0];
											if(d[3]=="default"&&d[4]!==""){
												au=d[4].replace("${start}",m[d[1]]["start"+nj]).replace("${timestamp}",T.timestamp).replace("${offset}",T.timestamp-m[d[1]]["start"+nj]);
											}
											else if(d[3]=="append"&&d[4]!==""){
												au+=d[4].replace("${start}",m[d[1]]["start"+nj]).replace("${timestamp}",T.timestamp).replace("${offset}",T.timestamp-m[d[1]]["start"+nj]);
											}
											else if(d[3]=="flussonic"||d[3]=="fs"||d[3]=="flussonic-hls") {
												au=au.replace(/([^\?]*\/)([^\?]*?)(\.|\?|$)(.*)/,"$1$2-"+m[d[1]]["start"+nj]+"-10800$3$4");
											}
											else if(d[3]=="shift"||1) {
												if(mc[0].indexOf("?")>0) au+="&";
												else au+="?";
												au+="utc="+m[d[1]]["start"+nj]+"&lutc="+T.timestamp;
											}
											
											if(T.timestamp>m[d[1]]["start"+nj]) //"SetTimeInterval":curPage.curCh["SetTimeInterval"],
												ch.unshift({"title":dt(m[d[1]]["start"+nj],true)+" - "+dt(m[d[1]]["end"+nj]) +"</span> "+m[d[1]]["title"+nj],"stream_url":au,"source_url":mc[0],"catchup":d[3],"catchup_source":d[4],"catchup_days":(-1*d[2]),"arcCurTime":m[d[1]]["start"+nj]});
											
											if(nj=="") nj=2;
											else nj++;;
										}
										c.XML_URL=c.SAVE_XML_URL=xml_url+"|";
									}
								}
								var au=mc[0];
								var def15=T.timestamp-900;
								if(d[3]=="default"&&d[4]!==""){
									au=d[4].replace("${start}",def15).replace("${timestamp}",T.timestamp).replace("${offset}",T.timestamp-def15);
								}
								else if(d[3]=="append"&&d[4]!==""){
									au+=d[4].replace("${start}",def15).replace("${timestamp}",T.timestamp).replace("${offset}",def15);
								}
								else if(d[3]=="flussonic"||d[3]=="fs"||d[3]=="flussonic-hls") {
									au=au.replace(/([^\?]*\/)([^\?]*?)(\.|\?|$)(.*)/,"$1$2-"+def15+"-10800$3$4");
								}
								else if(d[3]=="shift"||1) {
									if(mc[0].indexOf("?")>0) au+="&";
									else au+="?";
									au+="utc="+def15+"&lutc="+T.timestamp;
								}
								ch.unshift({"title":"15 минут назад","stream_url":au,"source_url":mc[0],"catchup":d[3],"catchup_source":d[4],"catchup_days":(-1*d[2]),"arcCurTime":def15});
								
								console.log(ch);
								data={"title":"_FPArchive_ "+d[0],"channels":ch};
								pq.data=data;
								c.toChannels(pq);
							}
						};
						xhrt.open('GET', u, true);
						xhrt.send();
						is_loadpage(1);
					}
				}
				else if(xml_url.indexOf("AddFavorite(")==0){
					console.log("add fav");
					var m=xml_url.match(/AddFavorite\((.*?)\)/)[1];
					if(m==""){
						insetSelect=insetCount+1;
						oInset[insetActive].focused(-1);
						oInset[insetActive].focused(-1);
						Main.ShowMenu("favmenu");
					}
					else{
						m=m.split(",");
						if(m.length==3){
							favarray={};
							favarray["stream_url"]="";
							favarray["search_on"]="";
							favarray["playlist_url"]=m[2];
							favarray["title"]=m[0];
							favarray["logo_30x30"]=m[1];
							insetSelect=insetCount+1;
							oInset[insetActive].focused(-1);
							oInset[insetActive].focused(-1);
							Main.ShowMenu("favmenu");
						}
						else Main.inf("Error format! Must be AddFavorite(title,icon,url); or AddFavorite();",2000);
					}		
				}
				else if(xml_url.indexOf("AddSearch(")==0){
					console.log("add fav");
					var m=xml_url.match(/AddSearch\((.*?)\)/)[1];
					m=m.split(",");
					if(m.length==3){
						FXMLPage.addGl(m[2],null,m[0],m[1]);
					}
					else Main.inf("Error format! Must be AddSearch(title,icon,url search);",2000);	
				}
				else if(xml_url.indexOf("app://")==0){
					var ch=pq.elCh;
					confirmed.create("Приложение появится в смартхаб<br>"+ch["title"],"Установить данное приложение?");
					confirmed.fun0=function(){
						var c=ch["playlist_url"].substring(6);		
						setTimeout(function(){
							is_loadpage(1);		
							if(c.indexOf("http")==0) savezipfile(c,ch["title"]);	
							else {	
								savezipfile("http://obovse.ru/widget/app/"+c);	
							}		
						},500);				
					};
					
				}
				else if(xml_url.indexOf("cmdsetWeatherId")==0){
					Main.GL["weather"]=xml_url.substring(15);
					Main.writeFile("settings",JsonSerialize(Main.GL));
					$_("weather").style.display="none";
					updateWeather();
				}	
				else if(xml_url.indexOf("extensions://")==0){
					c.XML_URL=c.SAVE_XML_URL=xml_url;
					Main.getChannels({"channels":[{"title":"Run extension...","playlist_url":xml_url}]},select,request_id);
					$_("ext").style.display="block";
					if(xml_url.indexOf("xsmart")>0)	$_inner("ext", '<iframe id="frame-id" style="margin-top: 0px; border:none; -webkit-transform: scaleX(1.13);" width="1280" height="640" src="'+xml_url.split("extensions://")[1]+'" />');
					else $_inner("ext", '<iframe id="frame-id" style="margin-top: 0px; border:none; " width="1280" height="640" src="'+xml_url.split("extensions://")[1]+'" />');

					$(document.getElementById('frame-id').contentWindow.document).keyup(function(e){
						console.log(e);
					            if(e.keyCode == 37){
					                i--;
					            };
					});
					Main.popUp("<img width='55' src='"+_img("_ST_important.png")+"' style='float:left;padding-right:5px;' /> " +
							"Запущено расширение<br>" +
							"Меню - Закрыть расширение<br>" +
							"CH UP / CH DOWN - Открыть другую вкладку" +
							"",2000);
					ext_focus();
				}
				else if(xml_url.indexOf("payd_")==0){
					console.log("set payd");
					if(xml_url.indexOf("payd_storage")==0){
						
						var dm=c.XML_URL.match(rCook);
						if(dm!=null) {dm=dm[3];}
						console.log(dm);
						if(zstorage[dm]==null) zstorage[dm]={};			
						zstorage[dm][xml_url]=pq.inputed.text;
						console.log(zstorage);
						console.log(JsonSerialize(zstorage));
						Main.writeFile("storage", JsonSerialize(zstorage),true);
					}
					if(typeof pq.elCh["menu"]=="object"){
						Main.ShowMenu("onlymenu");
						return;
					}
					var val=pq.inputed?pq.inputed.text:gV(pq.elCh,"value");									
					gP().channels[pq.elCh["index"]]["value"]=gP().input[pq.elCh["playlist_url"].substring(5)]=val;
					gP().count=0;
					gP().renderChannels(getSelect());
					oInset[insetActive].focused();
				}
				else if(xml_url.indexOf("game://")==0){
					var c=xml_url.substring(7);
					tgame=c;
					setTimeout(function(){
						eval(c+"();");
						Main.popUp("<b>Управление:</b><br>ОК: Вверх<br>Вниз: Снижение");
						},300);
				}
				else if(xml_url.indexOf("html://")==0){
					confirmed.create("<b>"+xml_url.substring(7)+"</b>","_FPOpen URL? This application will be closed_").fun0=function(){
						gP().XML_URL=gP().SAVE_XML_URL=xml_url;
						historySave();
						UrlRequest(addident("http://185.158.114.122/obovse.ru/smarttv/spider.php?id=cmdSpiderStat&s="+encodeURIComponent(pq.elCh["playlist_url"])+"&img="+gV(pq.elCh,"logo_30x30")));
						document.location=xml_url.substr(7);				
					};
				}			
				else if(xml_url.indexOf("javascript:")==0){
					eval("(function(){  try{"+xml_url.split("javascript:")[1]+"}catch(e){confirmed.create('Ошибка выполнения javascript:<br>'+e.message,gP().XML_DOMAIN);}  })();");
				}
				else if(xml_url=="submenu"){
					c.XML_URL=c.SAVE_XML_URL=c.mInset.page.XML_URL+"#submenu"+pq.elCh["index"];
					pq.data=prev[c.mInset.page.SAVE_XML_URL.split("#submenu")[0].split("#group=")[0]];
					pq.data["returnSelect"]=0;
					c.toChannels(pq);
				}
				else if(xml_url.indexOf("cmdmenu")==0){
					Main.ShowMenu();	
				}
				else if(xml_url.indexOf("cmdEpgRegion")==0) {
					set_epg(xml_url.substr(12));
				}
				else if(xml_url=="cmdAbout"||xml_url=="cmdOpenStart"||xml_url=="cmdHelp"||xml_url.indexOf("cmdHistory")==0||xml_url.indexOf("cmdSetWeather")==0||xml_url.indexOf("cmdSetSearch")==0) {
					Main.ShowMenuPlay(xml_url);
				}	
				else if(xml_url.indexOf("forkdlna")==0&&Main.GL["remoteip"]=="") {						
					Main.popUp("_FPNeobhUstIzap_ Remote Forkplayer!");						
				}
				else if(gV(pq.elCh,"js_url")!="") {
					clearInterval(Main.IntervalUpdateTime);
					clearInterval(Main.GlUpdateTime);
					addscript(pq.elCh["js_url"]);
				}
				else{
					if(xml_url.indexOf("xml://")==0) xml_url=xml_url.substring(6);
					
					if(xml_url.indexOf("torrent://")==0||xml_url.indexOf("magnet:")==0){
						var c1=xml_url.replace("torrent://","");
						if(Main.GL["torrserveactive"]){
							if(parseFloat(torver)>=1.2) xml_url="http://"+getip("torrserve")+"/stream/playlists.m3u?link="+encodeURIComponent(c1)+"&m3u";
							else xml_url="http://"+getip("torrserve")+"/torrent/play?m3u=true&link="+encodeURIComponent(c1);
						}
						else if(Main.GL["aceactive"]) xml_url="http://"+getip("acestream")+"/server/api?method=get_media_files&url="+encodeURIComponent(c1);
						else if(Main.build>=7) {
							elCh["url"]=c1;
							playMedia(elCh);
							return;
						}
						else {
							updateRemote();
							dnsconfirm(15);
							return;
						}
					}
					else if(xml_url.indexOf("torrentb64://")==0){
						if(Main.GL["aceactive"]){
							c.xhr = uHelper.create("direct");
							c.xhr.parse=function(s){
								var data = JsonParse(s);
								if(gV(data,"id")!="") c.openUrl(pq,"http://"+getip("acestream")+"/server/api?method=get_media_files&content_id="+data.id);
								else Main.inf("Error get acestream content id",1500);
							}
							c.xhr.postdata="data="+encodeURIComponent(xml_url.substring(13));
							c.xhr.get("http://api.torrentstream.net/upload/json");
						}
						else {
							updateRemote();
							dnsconfirm(15);
						}
					}
					
					if(xml_url.indexOf("hms")==0){
						is_type="hms";
						var data={"playlist_name":"","channels":[]};
						if(xml_url=="hms") {
							console.log(Main.GL["remoteip"]);
							data.channels.push({"title":"_FPNastroiki_ HMS!","playlist_url":"hms://settings","logo_30x30":"none"});
							if(Main.GL["remoteip"]==""){
								Main.popUp("_FPNeobhUstIzap_ Remote Forkplayer!");
								return "";
							}
							else {
								Main.GL["hms"]=Main.GL["remoteip"].split(":")[0]+":45397";
								xml_url="http://"+Main.GL["hms"]+"/MediaServer/Folders/0?start=0;count=0";
							}
						}
					}
					if(xml_url.indexOf("forkdlna")==0) xml_url="http://"+getip("remoteip")+"/treeview?/";	
					if(xml_url.indexOf("box_mac")>0) xml_url=xml_url.replace(/box_mac/g,"box_mac2");
					if(xml_url.indexOf("box_user")>0) xml_url=xml_url.replace(/box_user/g,"box_user2");
					if(xml_url.indexOf("tv/wlist.php")>-1) Main.popUp("Fork Store App Market<br>_FPPrilUstSh_");
					c.XML_URL=xml_url;
					var ref=pq.mInset.get("url",-2);
					if(ref=="") ref=c.XML_URL;
					if(ref.indexOf("http")!=0||ref.match(/(filmix)/)) ref="";
					console.log(xml_url);
					if(xml_url!="") {
						if(xml_url.indexOf("payd=on")>0){
							for(var i in pq.input){
								xml_url=sU(xml_url,"&payd_"+i+"="+encodeURIComponent(pq.input[i]));
							}
						}
						else if(xml_url.indexOf("=payd_")>0){
							console.log("set inp");
							for(var i in pq.input){
								console.log("repl "+i+" on "+pq.input[i]);
								xml_url=xml_url.replace("=payd_"+i,"="+encodeURIComponent(pq.input[i]));
							}
						}
						if(xml_url.indexOf("payd_storage")>0){
							var dm=xml_url.match(rCook);
							if(dm!=null) {dm=dm[3];}
							var regexp = new RegExp("=(payd_storage.*?)(&|$|#)","g");			
							while ((ch=regexp.exec(orig_xml_url)) != null)
							{
								console.log(ch[1]);
								var tmp="";
								if(zstorage[dm]!=null) if(zstorage[dm][ch[1]]!=null) tmp=zstorage[dm][ch[1]];
								xml_url=xml_url.replace(ch[1], tmp);
							}		
						}
				
					
					   
						c.openUrl(pq,xml_url);
						}
					}
				}
		}
		else if(elCh["stream_url"]!= "") {
			pq.mInset.put("s",pq.elCh["index"]);
			pq.mInset.put("top",gV(pq,"top"));
			pq.mInset.save();
			
			clearTimeout(advTimer);
			console.log("play "+elCh["stream_url"]);
			if(is_audio(elCh["stream_url"])&&Main.GL['audioplayer']>0&&pq.mode==null){
				vk_playaudio(pq.mInset.page.channels,getSelect());
				return c.cancel();
			}
			
			pq["url"]=elCh["stream_url"].replace(/\\\//g,"/");
			if(pq["url"].indexOf("setEpg")==0){
				var z=pq["url"].split("|-");
				if(z[3]=="") try{delete epg_arr[z[2]][z[1]];}catch(e){}
				else {
					if(typeof epg_arr[z[2]]=="undefined") epg_arr[z[2]]={};
					epg_arr[z[2]][z[1]]=z[3];
				}
				Main.writeFile("epg_set", JsonSerialize(epg_arr));
				tmf();
				setTimeout('Main.inf("'+z[1]+' уст. епг '+z[3]+'",1500);',150);
				return c.cancel();
			}
			if(c.adv(pq)) return;
			preparePlay();
			console.log("type "+pmode);
			try{
				if(!stopped&&!is_img(pq["url"])&&gV(pq.elCh,"type")!="img") {
					if(platform=="sams") samsStop();
					else if(pmode=="ifrhtml5") {				
						$_inner("other","");
						video.src="";
					}else if(pmode=="html5") {
						video.src="";
					}
					else{
						$_inner("jw","");
						$_inner("other","");
					}
				}
			}catch(e){}		
			
			if(pq["url"].indexOf("/hls/userencrypt/")>0){
				pq["url"]=parse_urlm(pq["url"]);
				console.log("conv="+pq["url"]);	
			}
			if(pq.mode!=null) pmode=elCh["openwith"]=pq.mode;
			pq.c=c;
			pq.curCh=elCh;
			
			elCh["url"]=UrlHelper(pq);
			console.log(elCh["url"]);
			if(!elCh["url"]) c.cancel();			
			else if(elCh["url"]&&elCh["url"]!="assync"){
				console.log(elCh["url"]);
				playMedia(elCh);
			}
		}
		else{
			c.cancel();
			Main.inf("Пустая ссылка!",1500);
		}
	},

	
};
var uParser = {
	create: function(method){
		
		
	},
	
};
var markedObj = {
	cancel:function(p){
		if(p==null)	var curPage=gP();
		else curPage=p;
		if(curPage!=null){
			for(var i=0;i<curPage.channels.length;i++){			
				if(curPage.is_mark_array[i]){					
					$_("titleid"+i).style.color="";
					$_("titleid"+i).style.fontWeight="";
					$_("titleid"+i).style.border="";
				}
			}
		}
		curPage.is_mark_array={};
		curPage.marked=0;
		curPage.is_mark=0;
	},
	entries:function(fun){
		var curPage=gP();	
		if(!curPage.is_mark) {
			try{	
				console.log("mark exec "+getSelect());
				fun(curPage.channels[getSelect()],getSelect());
			}
			catch(e){
				console.log(e);
			}
		}
		else {
			for(var i=0;i<curPage.channels.length;i++) {
				if(curPage.is_mark_array[i]) {
					console.log("mark exec "+i);
					try{
						fun(curPage.channels[i],i);
					}
					catch(e){
						console.log(e);
					}
				}
			}
		}
		return this;
	}
}
function arrDelValue(a,v){
	for(var i in a){
		if(a[i]==v) a.splice(i,1);
	}
	return a;
}
var rid=0,rcurlUrl="",lastUrl={};
var uHelper = {
	create: function(method,ccount){
		try{
		if(method==null) method="direct|rf|xml";
		var c = Object.create(this);
		c.request_id=++rid;
		c.method=method.split("|");
		if(method!="direct"&&method!="directnoheader"&&(Main.GL["remote"]==0||!Main.GL["remoteactive"])) c.method=arrDelValue(c.method,"rf");			
		
		var nd=-1;
		for(var i in c.method){
			if(c.method[i].indexOf("direct")==0) nd=i;
			if(c.method[i]=="direct"&&Main.GL["headers"]>0&&method.indexOf("directnoheader")==-1){				
				c.method.splice((i+1),0,"directnoheader");
			}
		}
		if(platform=="android-device"&&Main.build>=7) {
			c.hasandroid=1;
			if(nd==-1) nd=c.method.length-1;
			c.method.splice((i+1),0,"android");
		}
		else c.method=arrDelValue(c.method,"android");
		
		c.select=-4;
		omni_hor=4;
		c.mobile=1;
		c.retry=0;
		if(ccount==null) {
			lastUrl={};
			c.count=0;
		}
		else c.count=ccount+1;
		c.hidden=0;
		c.postdata="";
		c.atime=15000;
		c.addheaders={};
		c.fulllink="";
		c.mwtn=0;
		c.canceled=0;
		c.xhr=null;
		c.xhr2=null;
		c.xhr4=null;
		c.waitcnum=1;
		c.waitc={"start":false,"mode":null,"timer":null,"cmd":"","xml_url":"","init_dop":"","sel":0,"orig_xml_url":"","data_parse":"","with_proxy":null};
		}
		catch(e){
			console.log(e);
			Main.popUp("uErr "+e.message);
		}
		return c;
	},
	addh: function(h){
		this.addheaders=h;
		return this;
	},
	hid: function(){
		this.hidden=1;
		return this;
	},
	is_remote: function(){
		if(Main.GL["remote"]==0||!Main.GL["remoteactive"]) return 0;
		else return 1;
	},
	init: function(){
		if(this.request_id==null) this.request_id=Main.REQUEST_ID;
		if(this.mobile=1) this.ua=window.navigator.userAgent;
		else this.ua=ua_chrome;
	},
	showbar: function(s){
		if(!this.hidden||s=="off") statusbar(s,"link");
	},
	abort: function(){
		var c=this;
		console.log("xhr abort");
		//console.trace();
		c.canceled=1;
		clearTimeout(c.fastremote_timer);
		if(c.xhr!=null) c.xhr.abort();
		if(c.xhr2!=null) c.xhr2.abort();
		if(c.xhr4!=null) c.xhr4.abort();
		if(!c.hidden) c.showbar("off");
	},
	sendrparse: function(data,s){
		var c=this;
		var uh=uHelper.create("directnoheader|rf|proxy",c.count);
		//uh.parse=c.parse;
		uh.parse=function(s){
			console.log("res sendrparse"+s);
			console.log(c.parse);
			if(c.canceled){
				console.log("sendrparse canceled ");
				c.parse("Your aborted loaded page");
			}
			else c.parse(s);
		}
		var u="";
		if(typeof data["async"]=="object"){
			if(gV(data["async"],"post")!=""){
				u=data["async"]["post"].replace("%s",encodeURIComponent(s));
			}
		}
		if(u=="") u=sU(c.postlink||c.fulllink,"#POSTparse["+encodeURIComponent(data["parse"])+"]="+encodeURIComponent(s));
		if(gV(data,"data")!="") u=sU(u,"#POST"+data["data"]);		
		return uh.getI(u);
	},
	preparse: function(s){
		var c=this;
		//if(c.presendparse) return c.presendparse();
		if(c.canceled) {			
			console.log("preparse canceled ");
			console.trace();
			return;
		}
		lastUrl[c.method[c.retry]+c.fulllink]=s;
		console.log("preprse "+c.count);
		if(c.count>15) {
			console.log("Error. Many redirect parse > 3 "+c.fulllink);
			if(!c.hidden) statusbar("Error. Many redirect parse "+c.fulllink);
			c.abort();
			return c.parse("Error. Many redirect parse");
		}
		else if(s!=null) {
			if(s.indexOf("{")==0&&(s.indexOf('{"parse":"')==0||s.indexOf('"async"')>0)){
				console.log("INPRE PARSE "+s);			
				var data=JsonParse(s);
				console.log(data);		
				if(data&&data.parse){
					data.c=c;					
					if(data["fastremote"]&&typeof data["async"]=="object"){
						if(gV(data["async"],"send")!=""&&gV(data["async"],"get")!=""){
							return c.fastremote(data);
						}
					}
					else if(gV(data,"cors")=="js"){
						$.ajax({
							url: data["parse"],
							type: 'GET',
							dataType: 'jsonp',
						})
						.done(function(res) {
							console.log(res);
							var s=JsonSerialize(res)||res;
							c.sendrparse(data,s);
						});
						return c;
					}
					else{
						console.log("REMOTE SELF TO PARSE "+data["parse"]);	
						console.log("unselfparse");
						console.log(data);
						if(gV(data,"cors")=="local"){
							c.xhr2 = uHelper.create("directnoheader",c.count);			
						}
						else if(gV(data,"cors").indexOf("|")>0){
							c.xhr2 = uHelper.create(data["cors"],c.count);			
						}
						else if(app_cors) c.xhr2 = uHelper.create("directnoheader|rf",c.count);
						else c.xhr2 = uHelper.create("rf|xml",c.count);
						data.callback=c.xhr2.parse=function(s){
							console.log("unselfparse resp");
							if(c.canceled) c.parse(null);
							else if(typeof data["async"]=="object"&&0) c.preparse(s);
							else c.sendrparse(data,s);
						}
						c.showbar(data["parse"], "link");
						c.xhr2.get(data["parse"],data);
						return c;
					}
					
				}			
			}
		}		
		c.parse(s);
	},
	parse: function(){},
	umwt:function(data){
		var c=this;
		if(c.canceled) return;
		//if(c.request_id!=null) if(c.request_id!=data.request_id){			console.log("uHelper DIED OLD REQ ID "+c.request_id+" < "+data.request_id+"");			return;		}
		c.xhr4 = null;
		c.xhr4 = new XMLHttpRequest();
		c.xhr4.onreadystatechange = function (){
			if(c.xhr4.readyState == 4){
				if(c.xhr4.status==200&&c.xhr4.responseText!="wait"&&c.xhr4.responseText!=""){
					if(c.canceled) return;
					console.log(data);
					if(data.parsedata) data.parsedata.callback(c.xhr4.responseText);	
					else c.sendrparse(data,c.xhr4.responseText);		
					
				}
				else{
					c.mwtn++;
					if(c.mwtn<5) c.fastremote_timer= setTimeout(function(){
						if(!c.canceled) c.umwt(data);
					},4000);
					else{
						c.abort();
						if(!oInset[insetActive].is_ifr()){
							stopMedia(true);
							if(!c.hidden) Main.popUp("Истекло время ожидания получения ссылки! Попробуйте позже или включите RemoteFork для более быстрой обработки ссылок", 2500);
						}
						c.parse();
					}
				}
			}
		};
		c.xhr4.open('GET', data["async"]["get"], true);
		c.xhr4.send();
					
	},
	fastremote: function(data){
		var c=this;
		console.log("fastremote");
		console.log(data);
		var u=data["async"]["send"];
		var d=u.match(/..*?(http.*?)("|$)/);
		if(d!=null) c.showbar(d[1], "fulllink");
		c.xhr2 = null;
		c.xhr2 = new XMLHttpRequest();
		c.xhr2.onreadystatechange = function (){
			if (c.xhr2.readyState == 4){
				if(c.xhr2.responseText=="") {
					if(!c.hidden) Main.popUp("Ошибка self парсинга! Включите RemoteFork для более быстрой обработки ссылок "+url+"!", 2500);
					return c.parse("");
				}
				if(c.canceled) return;
				if(c.xhr2.status==200){
					c.mwtn=0;
					fastremote_timer=setTimeout(function(){
						c.umwt(data);
						},4000);
				}
				else {
					c.xhr2=null;
					if(!c.hidden) Main.popUp("Истекло время ожидания получения ссылки! Включите RemoteFork для более быстрой обработки ссылок "+url+"!", 2500);
				}
			}
		};
		c.xhr2.open('GET', u, true);
		c.xhr2.send();
	},
	b64DecodeUnicode:function (str) {	
		try{
			str=str.replace(/\n/g,"");
			str=atob(str);
		    return decodeURIComponent(str.split('').map(function(c) {
		        return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
		    }).join(''));
		}
		catch(e) {
			console.log(e);
			return str;
		}
	},
	waitresponse:function(o){
		var c=this;
		if(c.canceled) {
			console.log("waitresponse canceled");
			return;
		}
		o.response=c.b64DecodeUnicode(gV(o,"response"));
		if(gV(o,"status")=="ok"){
			console.log(o["id"]+" waitresponse "+o["url"]);
			//o.headers=b64DecodeUnicode(o.headers);			
			c.preparse(o.response);			
		}
		else {
			console.log("err waitresponse ");
			console.log(o);
			c.preparse(o.response);
		}
	},
	waitcurl:function(url){
	    var c=this;
		console.log("ANDR SEND parsecurl");
		if(Main.build>=7) {
			waitc[c.request_id]=this;
			if(url.indexOf("curl")==0) var g=parseCURL(url);
			else g={"method":"GET","url":url,"header":{}};
			andr.parsecurl(JsonSerialize(g),c.request_id);
		}
		else Main.inf("Update ForkNewBeta.apk for use request to "+url,1500);
		return c;
	},
	getArand: function(r) {
		var t=0,cur=0;
		for(var i in r) t+=r[i];
		rndWeight = Math.floor(Math.random() * t);
		for(var i in r){
			cur+=r[i];
			if(cur>=rndWeight) return i;
		}
	},
	rCurl:{"":25,"2":40,"3":15,"4":15},
	getcu:function(u){
		return "http://exec"+gV(u)+".remotecurl.spiderxml.com/curl/command/?uri=";
	},
	getDefCurl:function(){
		var c=this;
		
		if(document.location.href.indexOf("sub_server=")>0) Main.GL["serv"]=document.location.href.substr(document.location.href.indexOf("sub_server=")+11).split("#")[0];
	
		if(gV(Main.GL["serv"])!=""){
			Main.GL["serv"]=parseInt(Main.GL["serv"]);
			var x=0;
			for(var i in c.rCurl) {
				if(x==Main.GL["serv"]) return i;
				x++;
			}
		}
		return null;
	},
	settime:function(s){
		var offset=new Date().getTimezoneOffset();
		if(gV(s).indexOf("=")!=-1) {
			T.timestamp=Number(s.split("=")[1]);
			if(gV(s.split("="),2)!="") ipG=s.split("=")[2];
		}
		else T.timestamp=0;
		var timesec = T.timestamp*1000+offset*60000;
		if (!isNaN(timesec) && timesec > 16000000000) {
			T.inetTime = Math.ceil(timesec);
		} else {
			T.inetTime = Date.now()+offset*60000;
		}
		clearInterval(Main.IntervalUpdateTime);
		Main.IntervalUpdateTime = setInterval('SetTimeDate();', 1000);
	},
	loadgetlist:function(n){
		var c=this;
		n=gV(n);
		console.log("loadgetlist "+n);
		xhrl["p"+n] = uHelper.create("directnoheader");	
		xhrl["p"+n].hidden=1;
		xhrl["p"+n].parse=function(s){
			if(!prload){
				c.settime(s);
				prload=1;
				rcurlUrl=c.getcu(n);
				console.log("set curl remote "+rcurlUrl);
				c.updateDef();
				for(var i in c.rCurl) {
					if(i!=n&&xhrl["p"+i]!=null) xhrl["p"+i].abort();
				}
			}
		}
		xhrl["p"+n].get(c.getcu(n)+"ping");
	},
	updateDef: function(){
		var c=this;
		if(gV(cached,"start")==""){
			uHelper.create("directnoheader|rf|proxy").hid().get("http://komivp.github.io.spiderxml.com/index.js").parse=function(s){
				cached["start"]=s;
			}
		}
		if(userGrid==null&&Main.mac){
			uHelper.create("directnoheader").hid().getI("http://cloudflare.appfxml.com/browseraccount/?do=grid").parse=function(s){
				if(!userGrid) var rel=1;
				else rel=0;
				userGrid=JsonParse(gV(s));
				if(userGrid){
					if(is_start()&&handler=="menu"&&rel) gA().reload();
				}
			}
		}
	},
	updateCurl: function(){
		var c=this,tt=40;
		if(rcurlUrl==""){
			prload=0;
			var se=[];
			var tmp=JsonParse(JsonSerialize(c.rCurl));
			for(var i in c.rCurl){
				var n=c.getArand(tmp);
				se.push(n);
				delete tmp[n];
				setTimeout("if(!prload) uHelper.create('directnoheader').loadgetlist("+n+");",tt);
				tt+=1000;
			}
			console.log(se);			
		}
		else{
			c.xhr=uHelper.create("direct");
			c.xhr.hidden=1;
			c.xhr.parse=function(s){
				if(gV(s).indexOf("OK")==-1){
					rcurlUrl="";
					c.updateCurl();
				}
				else{
					c.updateDef();
					console.log("rcurl is okked!");
				}
			}
			c.xhr.get(rcurlUrl+"ping");
			
		}
	},
	curlUrl: function() {
		var c=this;
		if(rcurlUrl!="") return rcurlUrl;
		else{
			var u=c.getDefCurl();
			if(u==null) u=c.getArand(c.rCurl);
			return c.getcu(u);
		}
	},
	getI: function(u,parsedata) {
		return this.get(addident(u),parsedata);
	},
	get: function(u,parsedata) {
		var c=this;
		c.init();
		c.fulllink=u;

		if(u.indexOf("http://remotefo.rk/")==0) {
			c.method=["android"];
		}
		if(u.indexOf("usb://")==0){
			if(is_tizen) TUsbList(u.substr(5),c);			
			else if(platform=="sams"){
				if(u=="usb://") ScanUsbPort(c);			
				else getUsbList(u.substring(6),c);
			}
			else{
				Main.inf("Only for Tizen and Samsung maple api",1200);
				c.parse();
			}			
			return c;
		}
		var url=u;
		if(url.indexOf("#POST")>0){
			c.postdata=url.split("#POST")[1];
			url=url.split("#POST")[0];
		}
		if(is_local(u) && (c.method[c.retry]=="xml"||c.method[c.retry]=="proxy"||c.method[c.retry]=="remote")) {
			c.retry++;
			if(c.retry < c.method.length) c.get(u,parsedata);			
			else {
				if(!c.hidden) Main.inf("Error stream local parser",1200);
				c.abort();				
				c.parse();
			}
			return c;
		}
		if(gV(lastUrl,c.method[c.retry]+u+c.postdata)!=""){
			console.log("Error! Exists in lastUrl "+c.method[c.retry]+u);
			console.log(c.postdata);
			if(!c.hidden) statusbar("Error! Many redirects "+u);
			//c.abort();
			console.log(c.parse);
			c.parse(gV(lastUrl,c.method[c.retry]+u));
			return c;//.parse();//gV(lastUrl,c.method[c.retry]+u)
		}
		else lastUrl[c.method[c.retry]+u]="1";
		c.showbar(url, "link");
		xhr_abort=false;
		c.xhr = new XMLHttpRequest();
		c.xhr.onreadystatechange = function (){
			if (c.xhr.readyState == 4){
				clearTimeout(c.asTimer);
				console.log("get st "+c.xhr.status);
				if(c.canceled) return;
				if(u.indexOf("/")==0) return c.preparse(c.xhr.responseText);
				else if(c.xhr.status!=200&&c.xhr.status!=302){
					if(c.method[c.retry].indexOf("direct")==0){
						if(c.xhr.status>0||(is_local(u)&&app_cors)){
							if(!c.hidden) Main.inf("Error "+c.xhr.status+" "+u,1200);
							return c.parse(null);
						}
					}
					c.retry++;
					if(c.retry < c.method.length){
						return c.get(u,parsedata);
					}
					else {						
						if(!c.hidden) {
							is_loadpage(-1);
							Main.inf("Error stream parser network",1200);
						}
						return c.parse(null);
					}
				}

				c.preparse(c.xhr.responseText);
			}
		};
		if(u.indexOf("curl")==0) var lc=u;
		else lc='curl -L "'+url+'" -H "Accept-Language: ru,en;q=0.8,uk;q=0.6,bg;q=0.4" -H "User-Agent: '+c.ua+'" -H "Accept: text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8"';
		c.hasheaders=0;
		for(var i in c.addheaders){
			c.hasheaders=1;
			lc+=' -H "'+i+': '+c.addheaders[i]+'"';
		}
		if(c.postdata!==""){
			lc+=' -H "Content-Type: application/x-www-form-urlencoded" --data "'+c.postdata+'"';
		}
		console.log(c.method[c.retry]+" "+c.retry+" req "+u);
		switch(c.method[c.retry]){
			case "rf":
				url="http://"+Main.GL["remoteip"]+"/parserlink?"+encodeURIComponent(lc.replace(/\|/g,"-.-"));				
			break;
			case "proxy":
				serv=["195.88.208.101","46.36.218.194","185.158.114.122"];
				var x=(window._?_.random(0,2):2);
				url="http://"+serv[x]+"/xhr.php?u="+encodeURIComponent(lc);
				c.postlink=url;
			break;	
			case "xml":
				url=c.curlUrl()+encodeURIComponent(url);
				c.postlink=url;
				url+=addident();
			break;
			case "remote":
				var d={"async":{"send":prxremote+"?do=xhrremote2&u="+encodeURIComponent(url)+"&vp="+timestamp+"&time=7200&use_remote=|curl_androind|curl_windows|android-device|&use_country=&v=send&direct",
					"get":prxremote+"?do=xhrremote2&v=wget&hash="+md5(url),"post":""}}
				if(typeof parsedata=="object"){
					d.parsedata=parsedata;
					if(gV(parsedata["async"],"post")!="") d["async"]["post"]=gV(parsedata["async"],"post");
					if(gV(parsedata,"data")!="") d["data"]=gV(parsedata,"data");
				}
				c.fastremote(d);
				return c;
			break;
			case "direct":
				if(c.hasheaders&&Main.build>=7&&c.postdata=="") return c.waitcurl(lc);
			break;	
			case "android":
				return c.waitcurl(lc);
			break;
		}
		if(c.method[c.retry].match(/rf|proxy|xml/)){
			c.xhr.open('GET', url, true);
			c.xhr.send();
		}
		else if(u.indexOf("curl")==0){
			var curl=parseCURL(u);
			console.log("parseCURL "+curl.url);
			if(curl.method=="POST"){
				c.xhr.open('POST', curl.url, true);
				if(c.method[c.retry]=="direct") {for(var p in curl.header) if(p!="Content-Type") c.xhr.setRequestHeader(p,curl.header[p]);}							
				c.xhr.setRequestHeader('Content-Type', 'application/x-www-form-urlencoded; charset=UTF-8');
				c.xhr.send(curl.body);
			}
			else {
				c.xhr.open("GET", curl.url, true);
				if(c.method[c.retry]=="direct") { for(var p in curl.header) c.xhr.setRequestHeader(p,curl.header[p]); }
				c.xhr.send();
			}
		}
		else if(c.postdata!==""){
			c.xhr.open('POST', url, true);
			if(Main.series!="D"&&Main.series!="C"&&app_cors&&xhr_referer==3&&c.method[c.retry]!="directnoheader"){
				c.xhr.setRequestHeader("User-Agent", c.ua);
				c.xhr.setRequestHeader("Accept", "*/*");
				c.xhr.setRequestHeader("Accept-Encoding", "deflate");
			}
			if(c.method[c.retry]=="direct") {for(var i in c.addheaders) c.xhr.setRequestHeader(i, c.addheaders[i]);}
			c.xhr.setRequestHeader('Content-Type', 'application/x-www-form-urlencoded');
			c.xhr.send(c.postdata);
		}
		else {
			c.xhr.open('GET', url, true);
			if(Main.series!="D"&&Main.series!="C"&&app_cors&&xhr_referer==3&&c.method[c.retry]!="directnoheader"){
				c.xhr.setRequestHeader("User-Agent", c.ua);
				c.xhr.setRequestHeader("Accept", "*/*");
				c.xhr.setRequestHeader("Accept-Encoding", "deflate");
			}
			if(c.method[c.retry]=="direct") {				
				for(var i in c.addheaders) c.xhr.setRequestHeader(i, c.addheaders[i]);			
			}
			c.xhr.send();
		}
		c.asTimer=setTimeout(function(){
			if(!c.canceled) {
				xhr_abort=true;
				c.xhr.abort();
				if(!c.hidden) {
					Main.inf('_FPPrevLimOzh_',1500,'yellow');
				}
			}
			},c.atime);
		return c;
	  },
	  list:[],
	  recurFolder:function(a,ttl,desc){
		var ttl=gV(ttl);
		if(ttl!=="") ttl+=" ";
		
		for(var j in a){
			console.log(j);
			console.log(a[j]);
			if(j=="title") ttl+=a[j]+" ";
			else if(j=="file"&&gV(a,"file")!==""){
				if(gV(a,"poster")!=""){
					var dop='<img src="'+a["poster"]+'" style="width:180px;float:left;">';
				}
				else dop="";
				if(gV(desc)!=="") dop+=desc+"<br>";
				this.list.push({"title":ttl,"logo_30x30":gV(a,"poster"),"stream_url":a[j],"description":dop+ttl});					
			}
			else if(typeof a[j]=="object") this.recurFolder(a[j],ttl,desc);
		}
	  }
};

function getSelect(){
	if(typeof oInset[insetActive]!="undefined")	return parseInt(oInset[insetActive].select);
	else return 0;
}
function setSelect(s){
	if(s=="--") oInset[insetActive].select--;
	else if(s=="++") oInset[insetActive].select++;
	else oInset[insetActive].select=parseInt(s);
}
function curCh(m,v){
	return oInset[insetActive].curCh(m,v);
}

function setCaretPosition(pos) {
	var ctrl=VK.focus;
    if(ctrl.setSelectionRange) {
        ctrl.focus();
        ctrl.setSelectionRange(pos,pos);
        //alert(ctrl.setSelectionRange(pos,pos));
    }
    else if (ctrl.createTextRange) {
        var range = ctrl.createTextRange();
        range.collapse(true);
        range.moveEnd('character', pos);
        range.moveStart('character', pos);
        //alert(range.moveStart('character', pos));
        range.select();
    }
}
function VKinsert(word) { 
	VK.focus.focus();
	if(VK.focus.selectionStart){
	   start = VK.focus.selectionStart;
	   if(word=="-rem-") VK.focus.value = VK.focus.value.substring(0, start-1) +  VK.focus.value.substring(VK.focus.selectionEnd, VK.focus.value.length);
	   else VK.focus.value = VK.focus.value.substring(0, start) + word +  VK.focus.value.substring(VK.focus.selectionEnd, VK.focus.value.length);
	   VK.focus.focus();
	   if(word=="-rem-")  VK.focus.setSelectionRange(start -1, start -1);
	   else VK.focus.setSelectionRange(start + word.length, start + word.length);
	}
	else {
		start = VK.focus.value.length;
		if(word=="-rem-") VK.focus.value = VK.focus.value.substring(0, start-1);
		else VK.focus.value +=word;
	}
}
function copyToClipboard(elem) {
	  // create hidden text element, if it doesn't already exist
    var targetId = "_hiddenCopyText_";
    var isInput = elem.tagName === "INPUT" || elem.tagName === "TEXTAREA";
    var origSelectionStart, origSelectionEnd;
    if (isInput) {
        // can just use the original source element for the selection and copy
        target = elem;
        origSelectionStart = elem.selectionStart;
        origSelectionEnd = elem.selectionEnd;
    } else {
        // must use a temporary form element for the selection and copy
        target = document.getElementById(targetId);
        if (!target) {
            var target = document.createElement("textarea");
            target.style.position = "absolute";
            target.style.left = "-9999px";
            target.style.top = "0";
            target.id = targetId;
            document.body.appendChild(target);
        }
        target.textContent = elem.textContent;
    }
    // select the content
    var currentFocus = document.activeElement;
    target.focus();
    target.setSelectionRange(0, target.value.length);
    
    // copy the selection
    var succeed;
    try {
    	  succeed = document.execCommand("copy");
    } catch(e) {
        succeed = false;
    }
    // restore original focus
    if (currentFocus && typeof currentFocus.focus === "function") {
        currentFocus.focus();
    }
    
    if (isInput) {
        // restore prior selection
        elem.setSelectionRange(origSelectionStart, origSelectionEnd);
    } else {
        // clear temporary content
        target.textContent = "";
    }
    return succeed;
}
function exinobj(obj,k){
	var res=0;
	$.each(obj, function(ii, val ) {if(k==val) res=1;});
	return res;
}


var Inset={

		create: function() {
	    	var c = Object.create(this);
	    	c.id=oInset.length;
	    	c.history=[];
	    	c.title="_FPDobroPozhalovat_";
	    	c.icon="";
	    	c.fwhistory=[];
	    	c.isLoading=0;
	    	c.select=0;
	    	c.lastselect=null;
	    	c.XML_URL="about:blank";
	    	c.loadPage=null; 
	    	c.oldtvg=0;
	    	c.oldselpos98=-2;
	    	c.INC=-1;
	    	c.is_private=0;
	    	c.oldselpos=-2;
	    	return c;
		},	
		init: function(n){
			this.id=oInset.length;
			this.loadHist();
		},
		curCh: function(m,v){
			var c=this;
			if(m==null){
				if(c.page==null) return {};
				else if(typeof c.page.channels[c.select] =="undefined") return {};
				else return c.page.channels[c.select];
			}
			else {
				if(typeof c.curCh()=="undefined") return "";
				else {
					if(v==null)	return gV(c.curCh(),m);
					else {
						c.curCh()[m]=v;
						return true;
					}
				}
			}
		},
		is_ifr: function(ch){
			var c=this;
			if(c.page==null) return 0;
			if(c.page.IFRAMES.length==0) return 0;
			if(ch==null) ch=c.curCh();	
			if(gV(ch,"iframe")=="") return 0;
			else return 1;
		},
		mark: function(id,m,el){
			var c=this;
			console.log("mark "+id+"="+m+" / "+el);
			//console.trace();
			if($_("ch"+id)==null) {
				console.log("mark null");
				return;
			}
			$_("ch"+id).sel=m;
			var curPage=c.page;
			if(m){
				$_("ch"+id).className=$_("ch"+id).className.replace(/default/g,"selected");
				if(c.page.getTypePos(c.curCh(),c.select)=="list") {
					if(c.select>=0) rollTitle();
				}			
				
				var desc=gV(c.curCh("description"));
				var ch=c.curCh();
				//console.log(ch);
				//console.log(gV(c.curCh("description")));
				
				var bhtml="";
				if(typeof ch["green"]=="object"){
					bhtml+='<span onclick=\'keyHandler({"keycode":VK_GREEN});\'><div style="display: inline-block;border-radius:2px;padding: 6px; background: green;margin: 0px 3px;"></div> '+ch["green"]["title"]+"</span>";	
					$_("bt5").style.display="none";							
				}
				else $_("bt5").style.display="block";
				if(gV(ch,"yellow_url")!="") {
					if(gV(ch,"yellow_title")=="") ch["yellow_title"]=ch["yellow_url"];
					ch["yellow"]={"title":ch["yellow_title"],"playlist_url":ch["yellow_url"]};				
				}
				
				if(typeof ch["yellow"]=="object"){
					bhtml+='<span onclick=\'keyHandler({"keycode":VK_YELLOW});\'><div style="display: inline-block;border-radius:2px;padding: 6px; background: yellow;margin: 0px 1px 0px 4px;"></div> '+ch["yellow"]["title"]+"</span>";
					$_("bt6").style.display="none";									
				}
				else $_("bt6").style.display="block";
				if(bhtml!="") {
					 $_("bbot").style.display="block";
					 $_inner("bbot","<div style='float:right;background:#3f4b50;padding:4px 6px;'>"+bhtml+"</div>");
				}
				else  $_("bbot").style.display="none";
				
				if(desc!=""&&c.select>=0&&gV(ch,"template").indexOf("$description")==-1) {
					$_("description").style.display="block";
					console.log("set desc i="+c.select+" pos ");
					$_inner("description",desc);
					if(c.page.getTypePos(c.curCh(),c.select)=="list"){
						var i=c.select;
						while(i>=0&&c.page.getTypePos(curPage.channels[i],i)=="list") {
							i--;
						}
						i++;
					}
					else{
						var i=c.select;
						while(i<curPage.channels.length&&c.page.getTypePos(curPage.channels[i],i)!="list") i++;						
					}
					if(gV(gP().global,"startcontent")){
						if(i<gP().global.startcontent) i=gP().global.startcontent;
					}
					if(i>=0&&i<curPage.channels.length){
						var top_l=buff.scrollsitetop();
						var ch_pos = $_("ch"+i).offsetTop-top_l;
						console.log("LAST i="+i+" pos "+ch_pos+"/"+top_l);
						if(ch_pos<=0) ch_pos=0;
						else if(ch_pos>$_("scrollsite").offsetHeight) ch_pos=$_("scrollsite").offsetHeight;
						ch_pos=Math.ceil(ch_pos);
						$_("description").style.top=(ch_pos)+"px";
						$_("description").style.maxHeight=($_("scrollsite").offsetHeight-ch_pos)+"px";	
					}

					
				}
				else {
					$_("description").style.display="none";
					$_inner("description","");

				}
				if(gP("is_iptv")>2) {epg_getfull_last=0;epg_getfull();}
				if(c.select>=0&&(Main.GL["pip"]==2||(Main.GL["pip"]==1&&gP("is_iptv")>2))){
					Player.cur_time=0;
					clearTimeout(plmini_timer);
					console.log("start pip "+getSelect()+"...");
					if(c.curCh("stream_url")!=""){
						videoLoad("off");
						plmini_timer=setTimeout("play_mini();",2500);
					}
				}
			}
			else{
				$_("ch"+id).className=$_("ch"+id).className.replace(/selected/g,"default");
			}

		},
		 wheel:function(event) {
			 var c=this;
			var curPage=c.page;
			 var delta; // Направление скролла
		    // -1 - скролл вниз
		    // 1  - скролл вверх
		    event = event || window.event;
		    // Opera и IE работают со свойством wheelDelta
		    if (event.wheelDelta) {
		        delta = event.wheelDelta / 120;
		        // В Опере значение wheelDelta такое же, но с противоположным знаком
		        if (window.opera) delta = -delta;
		    // В реализации Gecko получим свойство detail
		    } else if (event.detail) {
		        delta = -event.detail / 3;
		    }
			console.log("wheel "+delta);
		    if(handler=='menu') {
		    	var s=c.select-3*delta;
		    	console.log(s);
		    	console.log(c.page.getTypePos(c.curCh(),c.select));
		    	if(s<0) oInset[insetActive].focused(0);
		    	else if(s>=curPage.channels.length) c.focused(curPage.channels.length-1);
		    	else {
		    		if(c.select>=0&&c.page.getTypePos(c.curCh(),c.select)=="list") c.focused(s);
		    		else if(delta<0) keyHandler({"keycode":VK_DOWN,"isTrusted":true});
		    		else keyHandler({"keycode":VK_UP,"isTrusted":true});
		    	}
		    	if (event.preventDefault)  event.preventDefault();
		    	event.returnValue = false;
		    }
		    
			//stepImg();
		},
		hint: function(){
			var c=this;
			var link="",dop="";
			if($_("statbar2").style.display!="none"&&gV($_("statbar2"),"mode")=="link") return;
			if(gV($_("statbar2"),"mode")=="hint") $_("statbar2").style.display="none";
			if(c.select>=0){
				dop=(getSelect()+1)+"/"+c.page.channels.length+" ";
				var link=c.curCh("playlist_url")+c.curCh("stream_url");
				if(c.curCh("search_on")!="") link=c.curCh("search_on");
				if(link=="submenu") link="[]";
				if(link=="md5hash") link=c.curCh("parser");
				if(c.curCh("sourceurl")!=""){
					c.ifrurl=1;
					$_inner("navurl",getInfoUrl(c.curCh("sourceurl")));				
				}
				else if(c.ifrurl){
					c.ifrurl=0;
					$_inner("navurl",getInfoUrl(c.page.XML_URL));		
				}
			}
			else if(c.select==-1){
				if(insetSelect<insetCount) link=oInset[insetSelect].get("url");
				else if(insetSelect==insetCount) link="new tab";
				else link=allI()[insetSelect];
			}
			if(link!="") statusbar(dop+link,"hint");
		},
		focused: function(n,el){
			stopRoll();			
			runtime=Date.now();
			clearTimeout(timerScroll);
			var c=this;
			if(n!=null) c.select=n;
			if(isNaN(c.select)) c.select=0;

			//console.log("FFocused "+n+"/"+c.select);
			if(c.page==null) return;

			if(c.select>=c.page.channels.length) c.select=c.page.channels.length-1;
			if(c.select>0) var cnt=0;
			else cnt=c.select;
			if(c.select!=-1) insetSelect=insetActive;
			var hsh=cnt+" "+menuSel+" "+menuSubSel+" "+sdbarSel+" "+insetSelect+" "+insetActive+" "+c.getTitle();
			if(sdbar!=null) hsh+=" "+sdbar.length;
			console.log("hsh "+hsh);
			if(c.page!=null&&(c.page.is_mark||c.page.marked)){
				if(!c.page.is_mark) {
					c.page.is_mark_array={};
					c.page.marked=0;
				}
				for(var i=0;i<c.page.channels.length;i++){			
					if(c.page.is_mark_array[i]){
						c.page.marked=1;
						$_("titleid"+i).style.color="#b40c00";
						$_("titleid"+i).style.fontWeight="bold";
						$_("titleid"+i).style.border="1px solid red";					
					}
					else {
						
						$_("titleid"+i).style.color="";
						$_("titleid"+i).style.fontWeight="";
						$_("titleid"+i).style.border="";
					}
				}
			}
			if(c.lastResel!=hsh){
				console.log(c.lastResel+"!="+hsh);
				renderInset();
				menu_sel();
				c.page.renderSidebar();
				sidebar_sel();
				omniSel();
				c.lastResel=hsh;
			}
			if(c.lastselect!=c.select && c.lastselect!=null&&$_("ch"+c.lastselect)!=null) c.mark(c.lastselect,0);
			console.log("render tooffmark="+(Date.now()-runtime)+" msec");
			if(c.select>=0){
				console.log("focused enderChannels "+n);
				c.page.renderChannels(c.select,"focused");
				console.log("render tomark="+(Date.now()-runtime)+" msec");
				c.mark(c.select,1,el);	
				if(el==null){
					mcanc=0;
					var cs=c.select;
					if($_("ch"+cs)!=null){
						var ch_pos=buff.chtop(cs)-buff.scrollsitetop();
						var site_bot=$_("scrollsite").offsetHeight;
						var y_t=Math.ceil($_("ch"+cs).offsetTop-site_bot*0.18);		
						var y_b=Math.ceil($_("ch"+cs).offsetTop+$_("ch"+cs).offsetHeight-site_bot*0.87);
						progScroll=1;
						if($_("ch"+cs).offsetTop<$_("scrollsite").offsetHeight*0.5||cs<1) buff.scrollsitetop(0); 
						else if(c.lastselect>=0&&c.lastselect<c.page.channels.length&&(c.select-c.lastselect==-10||c.select-c.lastselect==10)){
							var ch_lastpos=$_("ch"+c.lastselect).offsetTop-buff.scrollsitetop();
							buff.scrollsitetop(buff.scrollsitetop()+ch_pos-ch_lastpos);
						}
						else if(y_t<buff.scrollsitetop()) {
							buff.scrollsitetop(y_t);
						}
						else if(y_b>buff.scrollsitetop()) buff.scrollsitetop(y_b);
						if(n) gP().renderIcons(n);	
					}
				}
				runtime=Date.now()-runtime;
				console.log("render ch="+runtime+" msec per "+c.page.channels.length+" "+(runtime/c.page.channels.length).toFixed(5));
			}
			c.lastselect=c.select;
			c.hint();
		},
		sPosMaxY: function(){
			var c=this;
			var y=0;
			for(var i in c.page.sPos) if(c.page.sPos[i][1]>y) y=c.page.sPos[i][1];
			return y;
		},
		sPosGetMaxXbyRow:function(r){
			var c=this;
			var y=0;
			for(var i in c.page.sPos) if(c.page.sPos[i][0]>y&&c.page.sPos[i][1]==r) y=c.page.sPos[i][0];
			return y;
		},
		sPosGetXbyRow:function(px,py){
			var c=this;
			var max=c.sPosGetMaxXbyRow(py);
			console.log("sPosGetXbyRow from "+px+"/"+py+" max "+max);
			if(px>max) px=Math.ceil((px/startX)*max);
			var tmp=px;
			for(var i in c.page.sPos){
				if(c.page.sPos[i][0]==px&&c.page.sPos[i][1]==py) return i;
				else if(c.page.sPos[i][1]==py) tmp=i-1;
			}
			return tmp+1;
		},
		posStart: function(x,y){
			var c=this;

			oldselect=c.select;
			if(typeof c.page=="undefined") var count=0;
			else {
				count=c.page.channels.length;
				if(c.INC!=-1){
					if(c.INC<c.page.inc){
						console.log("posStart not inc");
						return;
					}
				}
			}
			if(count==0&&c.select>-1) return c.focused(-1);
			c.select=parseInt(c.select);
			if(c.select>=0){
				c.page.posX=c.page.sPos[c.select][0];	
				c.page.posY=c.page.sPos[c.select][1];	
				
			}
			console.log("x "+x+" y "+y+" from "+c.select+"");
			if(x!=0) {
				if(c.select>=0&&c.page.getTypePos(c.curCh(),c.select)=="list") {
					if((c.select+x*10)<0) c.select=0;
					else if((c.select+x*10)>=count){
						if(gV(c.page.global,"next_page_url")!=""&&c.select==count-1) {
							var ttl=c.title.match(/^Стр. (\d+) \/ (.*)$/);
							if(ttl!=null) var title="Стр. "+(ttl[1]*1+1)+" / "+ttl[2];
							else title="Стр. 2 / "+c.title;
							c.navigate({"title":title,"icon":""+c.icon,"playlist_url":gV(c.page.global,"next_page_url")});
						}
						else c.select=count-1;
					}
					else c.select=(1*c.select)+x*10;			
					
				}
				else c.select=(1*c.select)+x;
			}
			else if(y!=0){
				if(y==1) {
					if(c.select==-1||c.page.posY==c.sPosMaxY()) {
						if(c.page.posY==c.sPosMaxY()){
							$_("controlcontent").style.paddingBottom="70px";
							buff.scrollsitetop(buff.scrollsitetop()+70);
							setTimeout('$_("controlcontent").style.paddingBottom="43px";',100);
							return;
						}
						console.log("to start "+c.page.posY+"== "+c.sPosMaxY());
						c.select=c.sPosGetXbyRow(c.page.posX,0);
					}
					else {
						console.log("to next "+c.page.posX+","+(c.page.posY+1));
						c.select=c.sPosGetXbyRow(c.page.posX,++c.page.posY);
					}
					
				}
				else {
					if(c.select==-1) c.select=c.sPosGetXbyRow(c.page.posX,c.sPosMaxY());
					else if(c.page.posY==0) c.select=-1;
					else c.select=c.sPosGetXbyRow(c.page.posX,--c.page.posY);
				}
			}
			console.log("to "+c.select);	
			return c.focused();
		},
		play: function(n,mode){		
			var c=this;
			if(c.isLoading){
				c.stopLoad();
				c.loadPage=null;
				c.isLoading=0;
			}
			if(n!=null) c.select=n;
			
			
			if(c.select>=0&&c.select<c.page.channels.length){
				c.navigate(c.page.channels[c.select],mode);
			}
			
			
		},
		navigate: function(el,mode,goBack,inputed){
			var c=this;
			if(gV(c.page,"is_mark")){
				if(c.page.is_mark_array[c.select]) c.page.is_mark_array[c.select]=0;			
				else c.page.is_mark_array[c.select]=1;
				return c.focused();
			}		
			if(c.loadPage!=null) {
				c.stopLoad();
				setTimeout(function(){
					c.navigate(el,mode,goBack,inputed);
				},50);
				return;
			}
			if(el==null) return c.play();
			if(typeof el=="string") el={"title":el,"playlist_url":el,"stream_url":""};


			is_loadpage(1);
			
			c.loadPage=FXMLPage.create();		
			c.loadPage.parentURL=gV(c.page,"XML_URL");		
			c.loadPage.parentIMG=gV(c.page,"icon");		
			c.loadPage.parentTITLE=gV(c.page,"title");		
			c.loadPage.title=gV(el,"title");
			c.loadPage.icon=gV(el,"logo_30x30");
			c.loadPage.XML_URL=gV(el,"playlist_url")+gV(el,"stream_url");	
			c.loadPage.SAVE_XML_URL=gV(el,"playlist_url");			
			c.loadPage.count=-1;
			console.log("navogate "+c.loadPage.inc);
			console.log(gV(el,"iframeid"));
			console.log(gV(el,"iframeid")!="");
			if(gV(el,"iframeid")!==""){
				console.log("IS_IFR");
				goBack=true;
				if(gV(el,"sourceurl")!="") c.loadPage.IS_IFRAME=2;
				else c.loadPage.IS_IFRAME=1;
				console.log("IS_IFRAME="+c.loadPage.IS_IFRAME);
			}
			el["index"]=c.select;
			c.isLoading=1;
			c.el=el;
			sethash();
			var param={"elCh":el,"origelCh":JsonParse(JsonSerialize(el)),"top":buff.scrollsitetop(),"elGlobal":{},"mode":mode,"mInset":c,"goBack":goBack,"inputed":inputed,"input":{}};
			if(gV(mode)=="refresh") param["refresh"]=true;
			if(c.page&&c.page.input) param["input"]=c.page.input;
			console.log(param);
			if(gV(el,"navigateurl")!=""){
				param["data"]=el;
				c.loadPage.XML_URL=gV(el,"navigateurl");
				c.loadPage.toChannels(param);
			}
			else c.loadPage.openCh(param);
		},
		stopLoad: function(){
			var c=this;
			console.log("stopLoad");
			clearTimeout(asTimer);
			clearTimeout(fastremote_timer);	
			if(c.loadPage!=null) {
				c.loadPage.cancel();
			}
			c.isLoading=0;
			if(waitc.start){
				waitcurl("abort");
			}	
			if(is_ifr()){
				curPage.IFRAMES=[];
				for (var i in curPage.channels){
					curPage.channels[i]["iframe"]="";
					curPage.channels[i]["iframeid"]="";
				}
			}
			xhr2=null;
			xhr=null;
			xhr4=null;
			is_loadpage(0);
			//Main.listToMenu(select);
		},
		stop: function(){
			console.log("STOPPED");
			var c=this;
			if(c.loadPage!=null) {
				c.loadPage.cancel();
			}
			if(c.page!=null) {
				c.page.cancel();
			}
			c.focused();
		},
		cleargo: function(){
			var c=this;
			if(gV(c.page,"is_mark")){
				c.page.is_mark=false;
				c.page.marked=false;
				c.page.is_mark_array={};
			}
			favarray=null;
		},
		replace: function(ch){
			var c=this;
			c.cleargo();
			if(ch!=null) gP().channels=ch;
			gP().renderChannels(getSelect(),"update");
			c.focused();
		},
		reload: function(){
			var c=this;
			c.cleargo();
			c.navigateHist(-1,true);
		},
		back: function(){
			var c=this;
			c.cleargo();
			if(Main.GL["pip"]) {
				clearTimeout(plmini_timer);
			}
			if(c.loadPage!=null) c.stopLoad();		
			else c.navigateHist(-2);
		},
		forward: function(k){
			var c=this;
			if(k==null) k=0;		
			if(typeof c.fwhistory[k]=='undefined') Main.inf("_FPEmpty forward history_!", 1500);
			else{
				for(var i=0;i<=k;i++) c.history.push(c.fwhistory.shift());
				c.save();
			}
			c.navigateHist();
		},
		navigateHist: function(k,refresh){
			console.log("navigateHist "+k+" refresh "+refresh);
			var c=this;
			c.cleargo();
			console.log(c.history);
			if(c.loadPage!=null) {
				c.stopLoad();
				setTimeout(function(){
					c.navigateHist(k,refresh);
				},50);
				return;
			}
			if(k==null) k=-1;
			else k=parseInt(k);
			var n=c.history.length+k;
			console.log("n="+n);
			c.lastResel="";
			if(typeof c.history[n]=='undefined') Main.inf("_FPEmpty return history_!", 1500);
			else {
				if(k<-1){
					if(c.get("b")=="1") {
						Main.popUp("_FPEtaVklBzabl_!<br>_FPDlRvIn_ _FPMenu_ / _FPRazblVkl_", 1500);	
						return;
					}
					else{
						for(var i=-1;i>k;i--) c.fwhistory.unshift(c.history.pop());
					}
				}
				var x=c.history[n];
				if(gV(x,"url")=="") {
					c.history.pop();
					c.navigateHist();
				}
				else {
					if(k==-1&&c.XML_URL=="") c.XML_URL=x["url"];
					var CI=x["url"].split("#submenu")[0];
					if(CI==Main.starturl) Main.Password="";
					breakScreen(getInfoUrl(x["url"]));	
					var ch={"title":x["title"],"logo_30x30":x["img"],"stream_url":x["url"].replace("#stream_url",""),"playlist_url":"","parser": gV(x,"p"),"local":gV(x,"l"),"mb_parser":gV(x,"mp")};
					if(typeof prev[CI]=="object"){
						if(gV(prev[CI],"cacheinfo")=="nocache"||refresh) {
							console.log("del");
							delete(prev[CI]);
						}
						else if(c.XML_URL.indexOf("#submenu")>0){
							if(gV(prev[CI],"url")=="") prev[CI]["url"]=getInfoUrl(x["url"]);
						}
						var nO=JsonParse(JsonSerialize(prev[CI]));
						if(nO!=null&&x["url"].match(/^(http|searchEngines|view-source:)/)){
							goBack=true;
							console.log("prev goBack");
							c.page=FXMLPage.create();	
							c.page.typeSource="cache";
							c.page.count=-1;
							c.page.XML_URL=c.page.SAVE_XML_URL=x["url"];
							c.isLoading=0;
							c.page.channels=[];
							c.page.global={};
							nO["returnSelect"]=gV(x,"s");
							nO["returnTop"]=gV(x,"top");
							if(typeof nO["setcookie"]!="undefined") delete nO["setcookie"];
							console.log(nO);
							var pq={"elCh":ch,"data":nO,"mode":null,"mInset":c,"goBack":goBack};
							c.page.toChannels(pq);
							if(x["url"].indexOf("extensions://")==0) {
								$_("ext").style.display="block";
								ext_focus();
							}
							c.save();
							return;
						}
					}
					if(x.url.indexOf("#stream_url")>0){
						console.log("Load stream");
							if(is_hdgo(x.url)) ch["menu_url"]="hdgo";
						console.log(ch);	
						norek=true;
						c.navigate(ch);
					}
					else {
						if(refresh) {
							x["s"]=getSelect();
							var mode="refresh";
						}
						else mode=null;
						c.navigate({"title":x["title"],"defaultSelect":gV(x,"s"),"logo_30x30":x["img"],"playlist_url":x["url"],"parser": gV(x,"p"),"local":gV(x,"l"),"mb_parser":gV(x,"mp"),"stream_url":""},mode,true);
						
					}
					c.save();
				}
			}
		},
		getTitle:function(n){
			var c=this;

			var t=c.get("title").replace(/<.*?>/g,"").replace(/'/g,"");		
			
			if(c.loadPage!=null&&is_start(c.get("url"))){
				if(c.isLoading) return c.loadPage.XML_URL;
			}
			if(t=="") t=c.get("url");
			//console.log("t "+c.id+" "+t);
			if(c.is_private) t="*"+t;
			return t;
		},
		getIcon:function(n){
			var image=this.get("img").replace(/<.*?>/g,"").replace(/'/g,"");
			if(image=="") 	{
				for(var j=this.history.length-2;j>=0;j--) {
					if(is_start(this.history[j]["url"])) {
						if(image=="") image="none";
						break;
					}
					if(this.history["img"]!=""){
						image=gV(this.history[j],"img");
						break;
					}
				}
			}
			//if(image.indexOf("img/1px.png")>=0) image="none";
			return image;
		},
		save: function(s){
			if(this.is_private) return;
			if(s==null) s=this.history;
			Main.writeFile("url"+this.id,JsonSerialize(s));
		},
		get: function(v,k){
			if(k==null) k=-1;
			var n=this.history.length+k;
			if(typeof this.history[n]=='undefined') return "";
			else if(v==null) return this.history[n];
			else return gV(this.history[n],v);
		},
		put: function(name,v,k){
			if(k==null) k=-1;
			var n=this.history.length+k;
			if(typeof this.history[n]!='undefined') {
				this.history[n][name]=v;
				this.save();
			}
		},
		loadHist: function(s){
			var c=this;
			if(s==null) s=Main.readFile("url"+this.id);
			this.history=JsonParse(s);
			if(this.history==null) this.history=[];
			if(c.history.length==0) c.history.push({"url":Main.starturl,"title":"_FPDobroPozhalovat_","icon":"none"});
			c.title=c.getTitle();
			c.icon=c.getIcon();
		},
	};
