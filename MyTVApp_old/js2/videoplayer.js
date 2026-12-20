var Player = {
   plugin: null,
   Screen3Dplugin: null,
   SefPlugin: null,
   mode3D:0,
   h:0,
   w:0,
   cur_time:0,
   total_time:0,
   isMuted:false,
   oncur:0
};
var allMenuObject;
var allExitObject;
var currentType="";
var defaultClass=["stopButton","playButton","rewindButton","forwardButton","optionButton","prevButton","prevButton","nextButton"];
var exitBtnClass=["backKey","exitKey"];
var video;
var TIME_FOR_SEEK = 10;
var hideTimerId;
var rowID=1;
var cntIndex=1;
var tempcntIndex=-1;
var oldBuffer=0;
var dragged=false;
var stopped=true,terminated=false;
var eventtimer=null,media=null,paused=true,endTimer,glSec=0,end_ok=false,fst=false,refhdgo="",icoclose='data:image/png;base64, iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAAZdEVYdFNvZnR3YXJlAHBhaW50Lm5ldCA0LjAuMTnU1rJkAAAAm0lEQVQoU2WPMQrCQBREU1imSOkBPEYOlWN9SGFhYWFpyoCBFEE8go1gYalvllk1yYcHs7NvE34REW84Q1kshm4HF3jpMMFKJtdw992kYqvgIskg6enuCFV+/S/38HBuYZOkPBSSbxbEHuaShnIpdjBfkKKC/OsBrs6/BRVc6EKyvrxaUOLJRZLSa0bZne5aFTqM8JXyqINDRDQfRgrEgHddNAMAAAAASUVORK5CYII=';
var uplayer={},icoerr='data:image/png;base64, iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAYAAABV7bNHAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAAZdEVYdFNvZnR3YXJlAHBhaW50Lm5ldCA0LjAuMTnU1rJkAAACNElEQVR4Xu3Yvy50URQF8ClEJyQ0NF5AoaBSKLUSnUJoRUuCRCQ8AAoFmV5ColKbQiSUvALPgCjGOsmZZOdm3z13rj1/7pm1kl/x5e579rmrmMhX80qz2UySW7TDU+AW7fAUuEU7PAVu0Q5PgVu0w1PgFu3wFLhFOzwFbtEOT4FbtMNT4Bbt8BS4pdFo7PTRpPZxHtyCSzb7aE77OA9uUS7dS5Ur6Be+/+kH5Jnh39pcMA+j0Yj2oWW5BReTH3MKM/+0DvLMNdDmgpCP6ET70LLcgovJj9nTlnUCZ6xkzlzW5gI8exNzF9pMWW4RFwxYUDbigkGvC9qGY+EoOoQx7Z2i3IKLyI/paUES5sLfRa13wg/4jDZXlFvEpQIWlI24VJBbEJ6Nw3Q0pc0EeDa0BV3CV/SkzQR4NrQFXYm5V20mwDMWBCwoC8/KFnQH5wU8QuudoSqoDBbURiULCn/pvkc32kyAZ0tirhOfUN2Cug27q/0j3W3YzYIs2M2CLNjNgizYzYIs2M2CLNjNgizYzYIs2M2CLNjNgizYzYIs2M2CLNidTkGYm4DVDsxq50iYSaqghcx77Wxp50iYYUEWzLAgC2aqXRCeHcBLdAuLHTiD1rv1nPMrX1Ch/5PWYL4u3n3OmWFBUbIFbcB1dKjN5MH8pnh3P2cmnR/pbsBuFmTBbhZkwW4WZMFuFmTBbhZkwe5KFPQAu31yDwNf0KBgQW2woDYGpyCGYRiGYRiGYRimYGq1P0bl7L47Cp9jAAAAAElFTkSuQmCC';


var allPlayerButton={"stop":{"img":"_ST_button_pause.png","row":[0,1]},"play":{"img":"_ST_button_play.png","row":[1,1]},
		"rewind":{"img":"_ST_button_rewind.png","row":[2,1]},"forward":{"img":"_ST_button_forward.png","row":[3,1]},"option":{"img":"_ST_button_option.png","row":[4,1]},
		"lastview":{"img":"_ST_button_last.png","row":[5,1]},"prev":{"img":"_ST_button_prev.png","row":[6,1]},"next":{"img":"_ST_button_next.png","row":[7,1]},
		"qual_text":{"img":"_ST_button_hide.png","row":[0,3]},"exit_text":{"img":"_ST_button_close.png","row":[1,3]}};


function initPlayer() {
	try{

		if($_('video')==null){
		    var div   = document.createElement('div');
			div.id="video";
			div.style.display="none";
			div.style.position="absolute";
		    $_("main").appendChild(div);
		    video = $_('video');
		    return;
		}
		video = $_('video');

		for(var i in allPlayerButton){
			//$_(allMenuObject[i]).style.width=css_w(150)+"px";
			
			$_(i).onmousemove=function(event){
				resetFocus();
				rowID=allPlayerButton[this.id]["row"][1];
				cntIndex = allPlayerButton[this.id]["row"][0];
				if(rowID==3) this.style.background="#ff0000";
				else this.style.background="#aa2222";
				console.log("over="+this.id+"="+cntIndex);
			};
			$_(i).onclick=function(){
				if(rowID==3) this.style.background="#ff0000";
				else this.style.background="#aa2222";
				rowID=allPlayerButton[this.id]["row"][1];
				cntIndex = allPlayerButton[this.id]["row"][0];
				selectedButton();
			};
		};
		

		try{$_("rtime").style.width=css_w(230)+"px";}catch(e){}		
		
		$_("progressBall").onmousemove= function(event){
			return;
			resetFocus();
			$(this).toggleClass("progressBallHover");
			rowID=2;
			if(platform=="sams"){
				if(Player.total_time>0){
					$(".progressBallHover").draggable({
						axis: 'x',
						disabled: false,
						containment:'#progressBall',
						start: function(event, ui){					
							dragged=true;
						},
						stop: function(event, ui){
							var x=ui.position.left;
							var a=(x/innerW)*Player.total_time;
							x=Math.ceil(a-Player.cur_time);
							console.log("move:"+x);
							if(x>0) forwardMedia(x);
							else rewindMedia(x);									
							dragged=false;
						}
					});
				}
			}
			else if(uaJ=="mag"){
				//cntIndex = i; 
				if (video.currentTime > 0 ){
					/* to drag on progressBar, video plays from where progressBall will be pointing*/
					$(".progressBallHover").draggable({
						axis: 'x',
						disabled: false,
						containment:'#progressBall',
						start: function(event, ui){						
							video.pause();
							dragged=true;
						},
						stop: function(event, ui){
							var xmove=ui.position.left;
							video.currentTime=(xmove/innerW)*video.duration;
							video.play();								
							dragged=false;						
						}
					});
			    }
			}
			else if(pmode=="html5"||pmode=="ifrhtml5"){
				//cntIndex = i; 
				if (video.currentTime > 0 ){
					/* to drag on progressBar, video plays from where progressBall will be pointing*/
					$(".progressBallHover").draggable({
						axis: 'x',
						disabled: false,
						containment:'#progressBall',
						start: function(event, ui){						
							video.pause();
							dragged=true;
						},
						stop: function(event, ui){
							var xmove=ui.position.left;
							video.currentTime=(xmove/innerW)*video.duration;
							video.play();								
							dragged=false;						
						}
					});
			    }
			}
			else{
				if(media.playTime>0){
					/* to drag on progressBar, video plays from where progressBall will be pointing*/
					$(".progressBallHover").draggable({
						axis: 'x',
						disabled: false,
						containment:'#progressBall',
						start: function(event, ui){
							
							media.play(0);
							dragged=true;
						},
						stop: function(event, ui){
							var xmove=ui.position.left;
							media.seek((xmove/innerW)*media.playTime);
							media.play(1);									
							dragged=false;				
						}
					});
				}
			}
	   };	
	   $_("progressBall").onmouseout=function(event){
		   //$(".progressBallHover").draggable("disable");
	   };
	   	
	   $_('progressBarClick').onclick=function(e){
		   if(dragged||rek_url!="") return;
		  
			var x = e.pageX-$(this).offset().left;
		   
			curTime=getCur();
			totalTime=getTotal(); 
			if(is_arc){
				var tt=Math.ceil(T.timestamp-(1-(x/innerW))*gV(playElement,"catchup_days")*24*3600);
				console.log(tt);	
				arc_fwd=0;
				arc_timestamp=0;
				arcfwd(Math.ceil(tt-T.timestamp));				
			}
			else if(totalTime>0){	
				if(pmode=="playerjs"){
					uplayer[pmode].seek((x/innerW)*getTotal());
				}
				else if(pmode=="tizen"){
					var a=(x/innerW)*getTotal();
					//Main.popUp(a-getCur(), 1500);
					if(a>getCur()) forwardMedia(a-getCur());
					else rewindMedia(a-getCur());
				}
				else if(pmode=="jw"){
					jwplayer("jw").seek((x/innerW)*getTotal());
				}
				else if(platform=="sams"&&pmode=="media"){
					var a=(x/innerW)*Player.total_time;
					if(a>Player.cur_time) forwardMedia(a-Player.cur_time);
					else rewindMedia(a-Player.cur_time);
					console.log("move click"+(a-Player.cur_time));
				}
				else if(pmode=="media"||pmode=="ext"){
					media.seek((x/innerW)*media.playTime);
				}
				else if(uaJ=="dune"&&pmode=="media"){
					stb.setPositionInSeconds((x/innerW)*totalTime);
				}
				else if(uaJ=="mag"&&pmode=="media"){
					stb.SetPosTime((x/innerW)*totalTime);
				}
				else{
					video.currentTime=(x/innerW)*getTotal();
				}
				setTimeout("subRecount();",3000);
		   }
		
		};
	   $_("progressBarClick").onmouseout=function(event){
			 $_("thumb").style.display="none";
		    $_("arrowtime").style.display="none";
			$_("progressBarClick").style.height="8px";
			$_("progressBall").style.display="none";
	   };
		$_('progressBarClick').onmousemove=function(e){
		   //if(dragged) return;
			$_("progressBarClick").style.height="12px";
			$_("progressBall").style.display="block";
			curTime=getCur();
			totalTime=getTotal();
		   var pos = e.pageX-$(this).offset().left;
			if(is_arc){
				$_("arrowtime").style.display="block";
				if(pos/innerW>0.96) pos=Math.ceil(0.96*innerW);
				else if(pos/innerW<0.02) pos=85;
				$_("arrowtime").style.left=(pos-css_w(80))+"px";
				var tt=Math.ceil(T.timestamp-(1-(pos/innerW))*gV(playElement,"catchup_days")*24*3600);
				console.log(tt);
				$_inner('arrowtime', dt(tt,true,true));
				return;
			}
			
		   if((pstream&&!is_vod()&&totalTime<150)||isNaN(totalTime)) return;

		   $_("arrowtime").style.display="block";
		   var proc=pos-43;
		   if(proc<3) proc=3;
		   else if(proc>(innerW-95)) proc=innerW-95;
		   $_("arrowtime").style.left=proc+"px";  
		   var y=Math.ceil((pos/innerW)*totalTime);
		    $_inner('arrowtime', getTimeFromMS(y));
		   
		   if(platform!="sams"&&(pmode=="html5"||pmode=="ifrhtml5")&&false){
				$_("thumb").style.display="block";
				totalTime=Math.round(video.duration);
				if($_("thumbv")==null||$_("thumbv").currentSrc!=video.currentSrc) $_inner('thumb','<video width="'+css_w(128)+'" height="'+css_wh(72)+'" id="thumbv" class="thumb" src="' +video.currentSrc + '"></video>');
	            if(x<26) x=26;
				$_("thumb").style.left=css_w(x-29)+"px";
				$_("thumbv").currentTime=y; 
			} 
		
		};
		

	

	$_('jw').onmousemove=$_('player').onmousemove=$_('video').onmousemove=function(event){
		showPlayer();
		triggerHide();
	};	
	video.addEventListener("play",function(){
		videoLoad("off",-1);
		getVideoPlayInfo();
	});

	
	}
	catch(e){
		console.log(e);
		Main.popUp(e.message, 5500);
	}
	try{
		if(platform=="sams"){
			try{
				plaginAudio= $_('pluginAudio');
			    plaginNavi = $_('pluginObjectNNavi');
			    naviFirm = plaginNavi.GetFirmware();
			    
				}
				catch(e){naviFirm="";}
				try{
				    $_('pluginObjectSef').onmousemove=function(event){
				    	if(handler=="player") {
				    		showPlayer();
				    		triggerHide();
				    	}
				    };
				    $_('pluginPlayer').onmousemove=function(event){
				    	if(handler=="player") {
				    		showPlayer();
				    		triggerHide();
				    	}
				    };
				    document.body.onmousemove=function(event){
				    	if(handler=="player") {
				    		showPlayer();
				    		triggerHide();
				    	}
				    };
				    document.onmousemove=function(event){
				    	if(handler=="player") {
				    		showPlayer();
				    		triggerHide();
				    	}
				    };
				}
				catch(e){console.log(e);}
			    naviFirm = naviFirm.split('-');
			    if (naviFirm[1] && (naviFirm[1].indexOf('2011') != -1 || naviFirm[1].indexOf('2012') != -1 || naviFirm[1].indexOf('2013') != -1 || naviFirm[1].indexOf('2014') != -1|| naviFirm[1].indexOf('2015') != -1)) {
			        Player.SefPlugin = $_('pluginObjectSef');
			    }; 
			    if (Player.SefPlugin != null) {
			    	Player.Sef = true;
			    } else {
			    	Player.plugin = $_('pluginPlayer');
			    	Player.Sef = false;
			    }; 
			    plaginTVMW = $_('pluginObjectTVMW');
			    if ((Player.plugin != null || Player.Sef) && plaginTVMW != null) {
			    	Player.Screen3Dplugin = $_('pluginObjectScreen3D');
			    	if (Player.plugin!= null) {
			        	Player.plugin.OnBufferingStart = 'Player.OnBufferingStart';
			        	Player.plugin.OnBufferingProgress = 'Player.OnBufferingProgress';
			        	Player.plugin.OnBufferingComplete = 'Player.OnBufferingComplete';
			        	Player.plugin.OnCurrentPlayTime = 'Player.OnCurrentPlayTime';
			        }
			        plaginTVMW.SetMediaSource();
			        
			    } else {
			       Main.inf("Error initialization Player",2000,"red");
			    };
		}
		else{
			video.addEventListener("pause",function(){});	
			video.addEventListener("timeupdate",function(){getVideoPlayInfo();});
			video.addEventListener("error", function(event){html5error(event);});
			video.addEventListener("progress", function(){buffering();});
			//video.addEventListener("ended",endvideo,false);
		   
		}
	}
	catch(e){Main.popUp("ERR2: "+e.message, 5500);}
}



function err_rek(stat){
	Main.inf("");
	clearTimeout(advTimer);
	console.log("err_rek "+stat);
	rek_last=T.inetTime;
	rek_url="";
	is_adult=false;	
	if(handler!="menu") easystop();
	handler="menu";
	is_rek=false;
	setTimeout("gA().play(null,rek_mode);",250);
	setTimeout("is_adult=true;console.log('set rek_n=0;err_rek');rek_n=0;",45000);
	if(stat!=null){
		//UrlRequest("http://browser.appfxml.com/gstatic.php?do=rek&cid="+stat+"&appid="+rek_type+platform+"&hardware="+Main.hardware+"&box_server="+nServer+"&box_low="+box_low+"&title="+playElement["title"]);
	}
	//Main.popUp("errload "+stat,1000);
}
function easystop(onlystop){
	console.log("easystop stopped true");
	stopped=true;
	try{
		if(uaJ=="dune"&&pmode=="media"){
			try{stb.stop();}catch(e){}
		}
		else if(uaJ=="mag"&&pmode=="media"){
			stb.Stop();
		}
		else if(pmode=="tizen"){
			webapis.avplay.stop();
            webapis.avplay.close();
		}
		else if(platform=="sams"&&pmode=="media") samsStop();
		else if(pmode=="html5"||pmode=="ifrhtml5"){
			console.log("easy stop");
			if(platform=="android-device") video.style.display="none";
			video.pause();
			video.src=null;
		}
		else{
			$_inner("jw","");
			$_inner("other","");
		}
	}
	catch(e){}	
	console.log("easy stop "+platform);
	
	historySave();
	if(handler=="player"&&pmode!="jw") $_("loading").style.display="block";
	if(onlystop) return;
	sendr=true;	
	iptv_succed=false;
	curTime=-1;
	totalTime=0;
	$_("popUp").style.display="none";
	console.log("rek_url "+rek_url);
	clearTimeout(loaderTimer);
	clearTimeout(slideTimer);
	clearTimeout(endTimer);
	clearTimeout(plmini_timer);
	clearTimeout(eventtimer);
	clearTimeout(timeoutWork);
	epg_select=-1;
	clearTimeout(setRekTimer);
	clearTimeout(streamLifeTimer);	
	if(handler=="player") $_("loading").style.display="block";
	$_inner("ptt","");
}
var errauto,xhrremotetime=4800;
var html5error=function(event){
	try{
	console.log("pstream="+pstream);
	if(stopped) return;
	if(pmode!="jw"){
		console.log("CUR SRC="+$_("video").currentSrc);
		console.log(event);
		if(Main.GL["timeoutiptv"]>55) return;
		console.log("stopped="+stopped);
		//console.log(event.target.error.code);
		if(is_rek&&rek_url!=""&&!stopped&&handler!="menu") {
			
			if(ttmac) {
				Main.popUp("html5error rek="+event.target.error.code,1000);
				//Main.popUp("load cmd="+url);
			}
			if(event.target.error.code>=2&&event.target.error.code!=4) err_rek("errloadfile"+event.target.error.code);
			return;
		}
		if(stopped||handler=="menu"||rek_url!=""||event.target.error.code<2) return;
		//Main.popUp("Video error code: "+num, 1500);
	}
	//curTime=getCur();
	var tmpCur=curTime;
	console.log("curTime="+tmpCur);
	playUrl=streamnum(playElement["url"],1);
	if((!pstream||is_vod())&&curTime>1) {
		errauto=setTimeout(function(){
				if(!stopped) loadDataSrc(playUrl,true,tmpCur);
				},2500);
			Playerinf("_FPSoedineniePrervano_!"+curTime+playUrl);
		
		return;
	}
	iptv_retry++;
	if(pstream&&iptv_succed){
		setTimeout("if(!stopped) loadDataSrc(playUrl,true);",800);
		Playerinf("_FPOshibka_! _FPPodkluchenie_ "+iptv_retry+"...");
		return;
	}
	if(iptv_retry>3) {
		xhrremotetime=60;
		setTimeout("if(!stopped) stopMedia();",1000);
	}
	else{
		if(!plmini_on) {
			t=" _FPpodklucheniya_";			
			lifeN=0;
			lifeSec=-1;
			videoLoad("on");
			loadDataSrc(playUrl,true);
			Playerinf("_FPOshibka_"+t+"! _FPPodkluchenie_  "+(iptv_retry+1)+"...");
		}
	}

	}
	catch(e) {
		Main.popUp("html5error "+e.message, 1500);
	}
};
/*
Function setFocus()
@param -button index
@Description - This changes the color of the button from normal to focus (mouse over or remote keynavigation)
Returns  -void
*/


function FsetFocus(idx){
	
	idx=parseInt(idx);
	cntIndex=parseInt(cntIndex);
	var ni=cntIndex+idx;

	
	if(rowID==2 ){
		$_("progressBarClick").style.height="12px";
		$_("progressBall").style.display="block";
		if(idx!=0){
				idx==1?forwardMedia(60):rewindMedia(-60);
			}
		else{
				resetFocus();
	   		    $_("progressBall").className+=" progressBallHover";
	   		    $_("progressBarStatus").className+=" progressBallHover";
	   		    
		}
	}
	else {
		$_("progressBarClick").style.height="8px";
		$_("progressBall").style.display="none";
		for(var i in allPlayerButton){
			if(allPlayerButton[i]["row"][0]==ni && allPlayerButton[i]["row"][1]==rowID) {
				resetFocus();
				cntIndex=ni;
				if(rowID==3) $_(i).style.background="#ff0000";
				else $_(i).style.background="#aa2222";
				break;
			}
		}
		
	}
	
}
function selectedButton()
{
	console.log(rowID+"/"+cntIndex);
	rowID=parseInt(rowID);
	cntIndex=parseInt(cntIndex);
	if(rowID==1&&cntIndex<2){}
	else if(rek_url!="") return;
	if(rowID==1){
		switch(cntIndex){
			case 0: //pause the playing video	
				pauseMedia();	
			break;
			case 1://plays the video 
				if(saveTime>0&&rek_url==""){
					console.log("play save "+saveTime);
					PlaySaveTime();	
					return;
				}
				if(paused) goMedia();
			break;
			case 2://rewinds the video
					rewindMedia();
					break; 
			case 3: //forwards the video
					forwardMedia();
					break;
			case 4: //opens window for settings
					newOptions();
					break;
			case 5: //lastview
					flastView(true);
			break;
			case 6: //opens window for settings
					playPrev();
					cntIndex=6;FsetFocus(0);
			break;
			case 7: //opens window for settings
					playNext();
					cntIndex=7;FsetFocus(0);
			break;
			
		}
	}else if(rowID==3){
			switch(cntIndex){
				case 0://qual					
						minimizeplayer(true);
						return;
					
				break;
				case 1://exit same for the moment					
					stopMedia();
				break;
			}
		}
}
/*
@param - none
@Description - This changes the color of the button from focus to noramal (mouse over or remote keynavigation)
Returns  -void
*/
function resetFocus(){
	console.log("resetFocus");
	for(var i in allPlayerButton){
		$_(i).style.background="";
	};
	
	$_("progressBall").className="progressBall";
	$_("progressBarStatus").className="progressBarStatus";
}
/*
Function triggerHide()
@param -none
@Description - This triggers the hide function in 5 seconds
Returns  -void
*/
function triggerHide(t,n){		
		console.log("triggerHide "+t+" / "+n);
		clearTimeout(hideTimerId);
		if(handler=="menu"&&stopped) return;
		if(t==null) t=5000;
		if(n==null) n=0;
		hideTimerId=setTimeout("hidePlayer("+n+");", t);
}

/*
Function hidePlayer()
@param -none
@Description - function to hide the player controls
Returns  -void
*/
function hidePlayer(force){
	if(is_rek) return;
	if(!force&&($_("loading").style.display=="block"||glSec>0||handler=="qual"||paused||is_rek)){
		triggerHide(4500);		
	}
	else{
		console.log("hide player");
		if(platform=="android-device") andr.cmd("hideSystemUI");
		if(uaJ=="mag"){
			try{stb.SetWinMode(1);}catch(e){}
			try{stb.SetTopWin(1);}catch(e){}
		}
		else if(uaJ=="dune"){
			$_("player").style.display="none";
		}
		if(info_mode==1) return;
		else if(info_mode==3||Main.GL['time']>0){
			$_("playerBottom").style.display="none";
			$_("buttonTop").style.display="none";
			$_("recovery").style.display="none";
			$_("ptt").style.display="none";
			$_("epg_full").style.display="none";
			$_("infPl").style.display="none";
			$_("pstream").style.display="block";
			$_("player_time").style.display="block";
			try{$_("ico_p").style.display="none";}catch(e){}
			try{$_("infR").style.display="none";}catch(e){}
		}
		else if(info_mode==4){
			$_("playerBottom").style.display="none";
			$_("buttonTop").style.display="none";
			$_("recovery").style.display="none";
			$_("ptt").style.display="block";
			$_("pstream").style.display="block";
			$_("player_time").style.display="block";
			$_("epg_player").style.display="block";
			$_("epg_player").style.height=css_wh(85)+"px";
			try{$_("ico_p").style.display="none";}catch(e){}
			try{$_("info_num").style.display="none";}catch(e){}
			try{$_("infR").style.display="none";}catch(e){}
		}
		else{
			$_("playerBottom").style.display="none";
			$_("buttonTop").style.display="none";
			$_("ptt").style.display="none";
			$_("pstream").style.display="none";
			$_("recovery").style.display="none";
			$_("epg_full").style.display="none";
		}
	
		 $_("thumb").style.display="none";
		 try{
			 $_("arrowtime").style.display="none";
		 }
		 catch(e){}
	}
}

/*
Function showPlayer()
@param -none
@Description - function to show the player controls
Returns  -void
*/
function showPlayer(){
	if(uaJ=="mag"){
		try{stb.SetWinMode(0);}catch(e){}
		try{stb.SetTopWin(0);}catch(e){}
	}
	else if(uaJ=="dune"){
		$_("player").style.display="block";
	}	
	$_("playerBottom").style.display="block";
	if(!is_rek) $_("buttonTop").style.display="block";
	else return;
	$_("ptt").style.display="block";
	$_("pstream").style.display="block";
	$_("recovery").style.display="block";	
	try{$_("ico_p").style.display="block";}catch(e){}
	try{$_("infR").style.display="block";}catch(e){}
	try{
		$_("info_num").style.display="block";
		$_("epg_player").style.height=css_wh(45)+"px";
	}catch(e){}	
	if(rek_url==""){
		getshowEpg();	
	}
	if(platform=="sams") Player.GetResolution();
	
}

function getshowEpg(m){
	if(!is_rek&&gP().is_iptv>2&&epg_select>=0&&!plmini_on&&handler!="menu"&&$_("chtitle")!=null){
		try{
			//console.log("getshowEpg "+epg_select);
			$_("epg_full").style.display="block";
			var e=playElement["epg"];
			var se=null,html="";
			if(gV(e)!=""){
				if(typeof epg_ch_full[e] !="undefined") se=epg_ch_full[e];
				else if(typeof epg_ch[e] !="undefined")  se=epg_ch[e];				
			}
			console.log("se");
			//console.log(T.inetTime/1000);
			if(se!=null){
				var nj="",knj=0;
				while(typeof se["title"+nj] !="undefined"){
					if(epg_time>=se["start"+nj]&&epg_time<se["end"+nj]){
						curTime=epg_time-se["start"+nj];
						totalTime=se["end"+nj]-se["start"+nj];
						if(!is_arc){
							$_inner("remainingTime",getTimeFromMS(curTime).substring(0,5));
							$_inner("totalTime"," / " + getTimeFromMS(totalTime).substring(0,5));
							var pos=Math.ceil((curTime/totalTime)*innerW);
							setPosition(pos);
						}
						else if(arc_timestamp==0){
							$_inner("totalTime","/"+dt(se["end"+nj])+"<img  height='"+css_wh(18)+"' src='"+_img("_ST_live.png")+"' />");
							getVideoPlayInfo();
						}
					}					
					if((epg_time)<se["end"+nj]) {
						//console.log(dt(epg_time)+"<"+dt(se["end"+nj]));
						knj++;
						html+="<span style='color:rgb(197, 157, 157);'>"+dt(se["start"+nj])+" - "+dt(se["end"+nj]) +"</span> "+se["title"+nj]+"<br>";
					}
					if(nj=="") nj=2;
					else nj++;;
					if(knj>2) break;
				}
			}
			$_inner("epg_full",html);
			if($_("playerBottom").style.display!="block") $_("epg_full").style.display="none";
			if(html!="") {
				//console.log("TTl="+curCh("title"));
				tl=curCh("title");
						
				tl="<div id='progname' style='float:left;font-size:95%;overflow: hidden; width: 15%;'>"+tl+"</div>";
				
				$_inner("chtitle",tl);
			}
			else {
				if(typeof epg_ch_full[e] !="undefined") delete epg_ch_full[e];
				epg_getfull(playElement);
			}
			}
		catch(e){
			console.log(e);
		}
	}
	else $_("epg_full").style.display="none";
}
function epg_setPos(){
	if(!is_rek){
		var e=epg_channels[epg_select]["epg"];
		var ep=null;
		if(typeof e !="undefined"){
			if(typeof epg_ch_full[e] !="undefined") ep=epg_ch_full[e];
			else if(typeof epg_ch[e] !="undefined")  ep=epg_ch[e];				
		}
		if(ep!=null){
			var nj="";	
			while(typeof ep["title"+nj] !="undefined"){
				if(epg_time>=ep["start"+nj]&&epg_time<ep["end"+nj]) break;	
				if(nj=="") nj=2;
				else nj++;;
			}
			
			curTime=epg_time-ep["start"+nj];
			totalTime=ep["end"+nj]-ep["start"+nj];//info_mode
			if(!is_arc){
				$_inner("remainingTime",getTimeFromMS(curTime).substring(0,5));
				$_inner("totalTime"," / " + getTimeFromMS(totalTime).substring(0,5));
				var pos=Math.ceil((curTime/totalTime)*innerW);			
				setPosition(pos);
			}
		}
	}
}
/*
Function buffering()
@param - none
@Description - It implements the buffering of the video. As video buffers, the progress bar will 
gradually increases with light pink color, showing the buffering progress
Returns  -void
*/
function buffering(be)
{
	
	if(video||be!=null)
	{	
		try{if(be==null) {
			//console.log("buf="+video.buffered.end(0));
			be=video.buffered.end(0)/video.duration;		
		}
		var bufferPos= Math.ceil(be*innerW);}
		catch(e){bufferPos=NaN;}
		if(! isNaN(bufferPos)){
			setBufferPosition(bufferPos);
		}
	}
}

var gl_buf=0;
function setBufferPosition(position)
{
	if(position==null) position=gl_buf;
	else gl_buf=position;
	position-=40;
	if(position>gl_position) $_("progressBuffer").style.width=(position-gl_position)+'px';
	else $_("progressBuffer").style.width="0px";
}

function resetProgress(){

	clearTimeout(hideTimerId);
	showPlayer();
	$_('progressBall').className='progressBallInitial';
	$_("progressBuffer").style.width="0px";	
	$_("progressBarStatus").style.width='6px'; 
	$_('progressBall').style.marginLeft="-6px";
	
	$_inner("remainingTime","");	
	$_inner("totalTime","");	
	
	
	//cntIndex=1;
	rowID=1;
	try{
		FsetFocus(0);	
	}
	catch(e){
		console.log(e);
		Main.popUp("Err Play media5:<br>"+e.toString(),3000);
		loadDataSrc(url);
	}
	mouseDown =false;
	dragged=false;	

}
/*
Function getTimeFromMS()
@param- none
@Description- to convert the second in hr:min:sec formatted way
Returns- none
*/
function getTimeFromMS(sec)
{
	var time = Math.round(sec);
	var hours = Math.floor(time / 3600);
	var mins = Math.floor((time % 3600) / 60);
	var secs = Math.floor((time % 3600) % 60);
	if(hours<0||mins<0||secs<0) return "&#8734;";
	if (hours < 10)
		hours = "0" + hours;
	if (mins < 10)
		mins = "0" + mins;
	if (secs < 10)
		secs = "0" + secs;
	
	return hours + ":" + mins + ":" + secs;
	
}
/*
Function setPosition()
@param - position
@Description - to show the running video progress, it keeps track of 
progress status bar & progress ball as video runs.
Returns  -void
*/
var gl_position=0;
function setPosition(position)
{	
	gl_position=position;
	$_inner("progressBall","");
	if(innerW-position<13){
		$_('progressBall').style.marginLeft="-20px";
		$_("progressBarStatus").style.width=innerW+'px';
	}
	else if(position<=6) {
		$_("progressBarStatus").style.width='6px'; 
		$_('progressBall').style.marginLeft="-6px";
	}
	else {		
		$_("progressBarStatus").style.width=position+'px';	
		$_('progressBall').style.marginLeft="-6px";
	}
	setBufferPosition();	
}
/*
Function getVideoPlayInfo()
@param- none
@Description- to get the playing video information
Returns- none
*/

var lTime=0,curTime=0,totalTime=0,si=0;

function endrek(){
	$_("popUp").style.display="none";
	if(ttmac) {
		setTimeout('Main.popUp("endrek '+curTime+'/'+totalTime+'", 2000);',10000);
	}
	console.log("endrek");
	Main.popUp("", 100);
	Main.writeFile("rek", T.inetTime);
	is_adult=false;
	rek_last=T.inetTime;
	rek_q=0;
}
function endvideo(is_android){
	console.log("endvideo pl="+plmini_on+" "+curTime+"/"+totalTime+" is_android "+is_android);
	if(plmini_on) return;
	var curPage=gP();
	if(vk_audioplayer){
		if($_("vk_audio").style.display=="block") {
			if(vk_repeat) vk_playaudio(vk_audio_pl,vk_audio_sel); 
			else vk_playaudio(vk_audio_pl,++vk_audio_sel);
			if(vk_visual) {
				Main.popUp(vk_audio_pl[vk_audio_sel]["description"], 1500);
			}
			return;
		}
	}
	
	if(rek_url!=""){
		endrek();
		if(is_img(playUrl)||gV(playElement,"type")=="img"||(getCur() > 1 && getTotal()>2)){
			if(Point["impression"]!=null){
				loadadv(Point["impression"],"half");
			}
			if(Point["dstUrl"]!=null){
				loadadv(Point["dstUrl"],"half");
			}
			if(Point["start"]!=null){
				loadadv(Point["start"],"half");
				Point["start"]="";
			}
			if(Point["firstQuartile"]!=null) {
				loadadv(Point["firstQuartile"],"half");
				Point["firstQuartile"]="";
			}
			if(Point["midpoint"]!=null) {
				loadadv(Point["midpoint"],"half");
				Point["midpoint"]="";
			}
			if(Point["thirdQuartile"]!=null){
				loadadv(Point["thirdQuartile"],"half"); 
				Point["thirdQuartile"]="";
			}
			loadadv(gV(Point,"complete"),"half");
			//loadadv(Point["close"],"half");	
			UrlRequest("http://browser.appfxml.com/gstatic.php?do=rek&cid=close&appid="+rek_type+platform+"&hardware="+Main.hardware+"&box_server="+nServer+"&box_low="+box_low+"&title="+curCh("title")+"&"+playUrl);
			rek_url="";
		}
		else{
			UrlRequest("http://browser.appfxml.com/gstatic.php?do=rek&cid=errtimerek&appid="+rek_type+platform+"&hardware="+Main.hardware+"&vr="+vr+"&box_server="+nServer+"&box_low="+box_low+"&title="+curCh("title"));
		}
		if(platform=="android-device") stopMedia();
		else easystop();
		setTimeout("gA().play(null,rek_mode);",500);   
		return;
	}
	
	try{		
		if(is_android) {
			SaveTime("andr");
			if((pstream&&!is_vod(playUrl))||Main.GL['next']<=0) stopMedia(); 
			else {
				showPlayer();
				Main.popUp("Нажмите Назад или закройте видео для отмены действия <b>"+sNext[Main.GL['next']]+"</b> через 5сек.", 5000,"on");
				timerF=setTimeout(function(){
					endvideo();
				},5000);
			}			
		}
		else{		
			if(Main.GL["next"]==4) return;
			if(pstream&&!is_vod(playUrl)) return;		
			else if(parseInt(Main.GL['next'])==2) {
				easystop();
				preparePlay();
				loadDataSrc(playUrl);
			}
			else if(parseInt(Main.GL['next'])==1&&parseInt(getSelect())+1<curPage.channels.length&&curPage.channels[parseInt(getSelect())+1]["stream_url"]!='') playNext();
			else if(parseInt(Main.GL['next'])==3) playNext();
			else stopMedia();
		}
	}
	catch(e){stopMedia();}
	
}
function getCur(){
	if(is_rek&&rek_curtime) return rek_curtime;
	try{
		
	if(pmode=="playerjs"){
		curTime=Player.cur_time;
	}
	else if(pmode=="jw"){
		curTime=jwplayer("jw").getPosition();
	}
	else if(uaJ=="dune"&&pmode=="media"){
		curTime=stb.getPositionInSeconds();
	}
	else if(pmode=="tizen"){
		curTime=Player.cur_time/1000;
	}
	else if(uaJ=="mag"&&pmode=="media"){
		curTime=stb.GetPosTime();
	}
	else if(platform=="sams"&&pmode=="media"){
		curTime=Player.cur_time;
	}
	else if(pmode=="html5"||pmode=="ifrhtml5"){
		curTime=video.currentTime;
		if(uaJ=="spark"){
			curTime=video.currentTime;
			totalTime=parseInt(video.duration);
			if(totalTime>11000){
				totalTime=Math.ceil(totalTime/1000);
				if(curTime>totalTime) curTime=Math.ceil(curTime/1000);
			}
		}	
	}
	else {
		try{
			curTime=media.playPosition/1000;
		}	
		catch(e){curTime=0;}			
	}
	if(isNaN(curTime)||!isFinite(curTime)) curTime=0;
	curTime=Math.round(curTime);
	}
	catch(e){
		console.log(e);
		curTime=0;
	}
	//console.log("getcur "+curTime);
	return curTime;
}
function getTotal(){
	if(is_rek&&rek_totaltime) return rek_totaltime;
	try{
	if(pmode=="playerjs"){
		totalTime=Player.total_time;
	}
	else if(pmode=="jw"){
		totalTime=jwplayer("jw").getDuration();
	}
	else if(uaJ=="dune"&&pmode=="media"){	
		totalTime=stb.getLengthInSeconds();
	}
	else if(pmode=="tizen"){
		totalTime=webapis.avplay.getDuration()/1000;
	}
	else if(uaJ=="mag"&&pmode=="media"){
		totalTime=stb.GetMediaLen();
	}
	else if(platform=="sams"&&pmode=="media"){
		totalTime=Player.total_time;
	}
	else if(pmode=="html5"||pmode=="ifrhtml5"){
		totalTime=video.duration;
		if(uaJ=="spark"){
			curTime=video.currentTime;
			totalTime=parseInt(video.duration);
			if(totalTime>11000){
				totalTime=Math.ceil(totalTime/1000);
				if(curTime>totalTime) curTime=Math.ceil(curTime/1000);
			}
		}
	}
	else {
		try{
			totalTime=media.playTime/1000;		
		}
		catch(e){totalTime=0;}			
	}
	if(isNaN(totalTime)||!isFinite(totalTime)) totalTime=0;
	totalTime=Math.round(totalTime);
	}
	catch(e){
		console.log(e);
		totalTime=0;
	}
	return totalTime;
}
var sendr=true,sendonce=true,kklp=0;
function getVideoPlayInfo(tC,tT) {
	if(glSec!=0) return;
	try{
		if(plmini_on) return;
		si++;
		if(piframe&&sendr&&tT!=null){
			sendr=false;
		}
		if(tC!=null) curTime=Math.round(tC);
		else curTime=getCur();
		if(tT!=null) totalTime=tT;
		else totalTime=getTotal();
		
		if(vk_played()){
			console.log(curTime+"/"+totalTime);
			if(totalTime-curTime<=6&&totalTime>0) {
				if(!end_ok) endTimer=setTimeout("endvideo();",5200);
				end_ok=true;
			}
			if (curTime > 0&&totalTime>0) {
				var pos=Math.ceil((curTime/totalTime)*292);
				$_("vk_audio_pos").style.width=css_wh(pos)+"px";
				$_inner("rtma","-"+(to2(totalTime-curTime)));
			}			
			return;
		}
		if (curTime > 0||totalTime>0) {
			if($_("statbar2").style.display!="none") statusbar("off");
			if(pmode=="html5"||pmode=="ifrhtml5"){
				iptv_succed=true;
				iptv_retry=0;
			}
			getBufferingInfo();
			if($_("loading").style.display=="block") {
				videoLoad("off",curTime);				
			}
			if(pmode=="jw"){
				var html="";
				if(typeof jwplayer("jw").getVisualQuality().level.width!="undefined") html+= jwplayer("jw").getVisualQuality().level.width+"x"+jwplayer("jw").getVisualQuality().level.height;
				else if($_("jwvideo")!=null) {
					if($_("jwvideo").videoWidth) html+= $_("jwvideo").videoWidth+"x"+$_("jwvideo").videoHeight;
				}
				html+=" "+optScreenJW[Main.GL["xmode"]];
				html+=" "+jwplayer("jw").getProvider().name;
				if(jwplayer("jw").getQualityLevels().length>1){
					var bitrate=jwplayer("jw").getQualityLevels()[jwplayer("jw").getCurrentQuality()].bitrate;
					var quality=jwplayer("jw").getCurrentQuality();
					if(quality==0) quality="Auto";
					html+=" Качество: ";
					if(!isNaN(bitrate)) html+=Math.ceil(bitrate/1000)+"kbps";
					html+=" ["+quality+"/"+(jwplayer("jw").getQualityLevels().length-1)+"]";
				}
				
				if(jwplayer("jw").getAudioTracks().length>1){
					var curA=jwplayer("jw").getCurrentAudioTrack();
					if(curA==0) curA="Auto";
					html+=" Аудио: "+jwplayer("jw").getAudioTracks()[jwplayer("jw").getCurrentAudioTrack()].name+" ["+curA+"/"+jwplayer("jw").getAudioTracks().length+"]";
				}
				
				$_inner("infR", html);
			}
			if(fst){
				if(pmode=="html5"||pmode=="ifrhtml5"){
					if(video.videoWidth){						
						$_inner("infR",video.videoWidth+"x"+video.videoHeight);
						Playerinf("");
					}
					if(Main.GL['xmode']>0) setVideoResolution();	
				}
				fst=false;
			}
			if(rek_url!=""&&totalTime>0&&curTime>1&&!plmini_on) {
				if(totalTime>600){
					rek_url="";
					stopMedia();
					setTimeout("gA().play(null,pmode);",500);
					return;
				}
				if(lTime!=curTime){
					lTime=curTime;
					console.log("rek on "+curTime+"/"+totalTime);
					if(Point["skipTime"]>0&&Point["skipTime"]<curTime&&curTime<=totalTime){
						rekBox("Пропустить рекламу <img width=15 src='"+_img("_ST_enter.png")+"' />");
					}
					else {						
						if(Point["skipTime"]>0&&Point["skipTime"]<totalTime) var ost=Point["skipTime"]-curTime;
						else ost=totalTime-curTime;
						if(ost<0) ost=0;
						rekBox("Пропустить через "+ost+" сек.");
					}
					if(Point["impression"]!=null){
						loadadv(Point["impression"],"half");
						Point["impression"]=null;
					}
					if(Point["dstUrl"]!=null){
							loadadv(Point["dstUrl"],"half");
							Point["dstUrl"]=null;
					}
					if(Point["start"]!=null){						
						loadadv(Point["start"],"half");						
						Point["start"]=null;
					}
					else if(Math.round(totalTime/2)==curTime){
						if(Point["firstQuartile"]!=null) {
							loadadv(Point["firstQuartile"],"half");
							Point["firstQuartile"]=null;
						}
						loadadv(Point["midpoint"],"half");
						Point["midpoint"]=null;
					}
					else if(Math.round(totalTime/4)==curTime){
						loadadv(Point["firstQuartile"],"half");
						Point["firstQuartile"]=null;
					}
					else if(Math.round((totalTime/4)*3)==curTime){
						if(Point["midpoint"]!=null) {
							loadadv(Point["midpoint"],"half");
							Point["midpoint"]=null;
						}
						loadadv(Point["thirdQuartile"],"half");
						Point["thirdQuartile"]=null;
						
					}
					if(totalTime-curTime<=1){//&&(pmode!="html5"||platform=="sams")
						if(!end_ok) endTimer=setTimeout("endvideo();",1000);
						end_ok=true;
			    		return;
					}
				}
			}				
			if(playUrlAudio!=""&&sound!=null){
				if(handler=="menu") sound.pause();
				else{
					if(curTime==0) sound.play();
					if(!paused){
						if(Math.abs($_("video").currentTime-sound.currentTime)>0&&Math.abs(totalTime-sound.duration)<10&&totalTime>10) {
							if(--soundn<1){
								if(pmode=="html5"||pmode=="ifrhtml5") sound.currentTime=$_("video").currentTime;
								else sound.currentTime=curTime;
								
								Main.popUp("audio sync "+sound.currentTime+"<br>cur="+curTime+"<br>Tot="+totalTime,800);
								
								sound.play();
								soundn=20;
							}
						}
					}
				}
			}
			if(curTime>totalTime&&curTime>11*3600) curTime=0;
			//if(ttmac) Playerinf("ct="+curTime);
			if(curTime==10&&handler=="player"&&rek_url=="") gP().sendStat(1);
			
			if($_("epg_full").style.display=="block"){
				epg_setPos();
				return;
			}
				
			if(Main.timeStart>0&&rek_url==""){
				saveTime=Main.timeStart;
				Main.timeStart=0;
				PlaySaveTime();
				if(pmode=="ifrhtml5"){}
				if(pmode=="html5") video.style.display="block";
				else $_("jw").style.display="block";
			}
			if(pmode!="jw"&&totalTime>10&&totalTime>curTime&&totalTime-curTime<=5&&(!pstream||is_vod(playUrl))&&rek_url==""&&Main.GL["next"]!=4){	//&&(pmode!="html5"||platform=="sams")			
				if(!end_ok) endTimer=setTimeout("endvideo();",6000);
				end_ok=true;
			}
			if(curTime<30&&totalTime>70&&!paused) getSaveTime();
			else {
				$_inner("recovery","");
				saveTime = 0;
			}
			//console.log(curTime);
			if(!is_arc){
				$_inner("remainingTime",getTimeFromMS(curTime));
				$_inner("totalTime","/" + getTimeFromMS(totalTime));				
				var pos=Math.ceil((curTime/totalTime)*innerW);
				if(pos>innerW) pos=innerW;
				setPosition(pos);
				if(curTime>=30&&curTime %15 == 0) SaveTime();
			}
		}
		if(is_arc) {
			if(arc_timestamp==0) {
				var xt=T.timestamp;	
			}
			else {
				xt=arc_timestamp+curTime;
				$_inner("totalTime","<img height='"+css_wh(18)+"' src='"+_img("_ST_archive.png")+"' /> "+gV(playElement,"catchup_days"));
			}
			var tt=T.timestamp-gV(playElement,"catchup_days")*24*3600;
			var ct=tt+T.timestamp-xt;
			if(arc_timestamp==0){
				$_inner("remainingTime",dt(xt,false,false));
			}
			else $_inner("remainingTime",dt(xt,true,true));
		
			pos=Math.ceil(((xt-tt)/(T.timestamp-tt))*innerW);	
			
			setPosition(pos);
			
		}
	}
	catch(e){}
}
var statU="",statU2="",r2,r2t;

function getBufferingInfo(){
	if(platform!="sams"&&pmode=="media"&&pstream){
		try{
			var playInfo=media.mediaPlayInfo();
			var mbitSec=((playInfo.bitrateInstant)/1048576).toFixed(2);
			if(isNaN(mbitSec)){
		
			}
			else{
				if(mbitSec>0){
					$_inner("pinfo",""+mbitSec+" Mbit/s");
				}
			}	
		}
		catch(e){}
	}
}
/*
Function loadDataSrc()
@param- autoplay, to strt the video without clicking play button
@Description- sets the source to video object
Returns- none
*/
var vk_mini,old_y="";
function UrlHelper(pq){//url,mini,remote,ypost,request_id
	if(app_cors_once) {
		app_cors=false;		
		console.log("set app_cors false");
	}
	var xhr=null;
	m3u8_url="";
	//if(ttmac) Main.popUp("REF="+xhr_referer,1100);
	var url=pq["url"];
	if(pq.mini)	var mini=1;
	else mini=0;
	if(url.indexOf("=postmd5") > 0)
	{
		
		console.log("stream post");
		var uh = uHelper.create();
		uh.parse=function(s){
			//pq.curCh["stream_url"]=s;
			console.log("play "+s);
			if(mini) play_mini(s);
			else {
				pq.curCh["url"]=s;
				playMedia(pq.curCh);
			}
		}
		uh.remote=0;
		if(gV(pq.curCh,"postmd5")=="") {
			Main.inf("_FPOshibka_ _FPparsingaVideossilki_! Empty POST",2000);
			return "";
		}
		uh.postdata="postmd5="+encodeURIComponent(pq.curCh["postmd5"]);
		uh.local=1;
		uh.allowproxy=1;
		uh.get(url);
		
		return "assync";
	}
	else if(url.indexOf("#playerjs") > 0)
	{
		pmode="playerjs";
		uplayer[pmode]={
			fullscreen:function(){
				$_("playerjs").contentWindow.postMessage({"api":"fullscreen"}, "*");	
			},
			volume:function(x){
				$_("playerjs").contentWindow.postMessage({"api":"volume","set":x}, "*");	
			},
			play:function(){
				$_("jw").style.zIndex="0";
				$_("playerjs").contentWindow.postMessage({"api":"play"}, "*");	
			},
			pause:function(){				
				$_("playerjs").contentWindow.postMessage({"api":"pause"}, "*");	
			},			
			stop:function(){
				//pmode="";
				$_inner("jw","");
			},
			message:function(event){				
				console.log(event);
				if(event.data.event=="inited"){
					$_("jw").style.zIndex="2";
					this.play();			
				}
				else if(event.data.event=="resumed"){
					paused=false;				
				}
				else if(event.data.event=="paused"){
					paused=true;				
				}
				else if(event.data.event=="ended"){
					endvideo();				
				}
				else if(event.data.event=="time"){
					Player.cur_time=Math.ceil(event.data.data);
					Player.total_time=Math.ceil(event.data.duration);
					if(Player.cur_time>3) $_("jw").style.zIndex="0";
					else $_("jw").style.zIndex="2";
					if(Player.total_time>0) getVideoPlayInfo(Player.cur_time,Player.total_time);
				}
				else if(typeof event.data!="undefined"){
					if(typeof event.data.duration!="undefined") Player.total_time=Math.ceil(event.data.duration);
					if(typeof event.data.played!="undefined") Player.cur_time=Math.ceil(event.data.played);
					if(Player.cur_time>3) $_("jw").style.zIndex="0";
					else $_("jw").style.zIndex="2";
					getVideoPlayInfo(Player.cur_time,Player.total_time);
				}
				
			},
			seek:function(n){
				console.log("seek to "+n);
				$_("playerjs").contentWindow.postMessage({"api":"seek","set":n}, "*");	
			}
		}
		if(platform=="android-device") {
			$_("player").style.backgroundColor="transparent";
			
		}
		pq.curCh["url"]=url;
		playMedia(pq.curCh);
		return "assync";
	}
	else if(url.indexOf("youtube.com/watch?v=") > 0 || url.indexOf("youtube.com/embed") > 0 || url.indexOf("youtube.com/video") > 0|| url.indexOf("youtu.be/") > 0)
	{
		var video_id="";
		ypost=gV(pq,"ypost");
		console.log("ypost="+ypost);
		statusbar(url, "link");
		if (url.indexOf("v=") > 0)  video_id = url.substr(url.indexOf('=')+1);
		else if(url.indexOf("embed") > 0)  video_id = url.substr(url.indexOf('embed/')+6);
		else if(url.indexOf("video") > 0)  video_id = url.substr(url.indexOf('video/')+6);
		else if(url.indexOf("youtu.be/") > 0)  video_id = url.substr(url.indexOf('youtu.be/')+9);
		if(video_id==""){Main.inf("_FPNevernayaSsilka_ youtube!",1500);stopMedia();return;}
		if (video_id.indexOf("?") > 0) video_id=video_id.substr(0,video_id.indexOf("?"));
		var u="https://www.youtube.com/watch?v="+video_id+"&gl=US&hl=en&has_verified=1&bpctr=9999999999";
		// var u2="http://185.158.114.122/obovse.ru/smarttv/api.php?do=youtube-dl-html&v="+video_id+"&box_client=lg&box_mac="+Main.mac+"&tvp="+timestamp+"&country="+ipCountry;
		if(timestamp>=3) var ser="";
		else if(Math.random()>0.5) ser=4;
		else ser=3;
		u2="http://exec"+ser+".remotecurl.ru/curl/yt-dlp.php?do=youtube&v="+video_id;
		
		var uh = uHelper.create("directnoheader|rf");
		var uh2 = uHelper.create("directnoheader");
		uh2.local=1;
		uh2.atime=45000;
		var P1="",P2="";
		uh.parse=function(s){
			if(s.indexOf("Our systems have detected unusual traffic from your computer network")>0){
				Main.inf("YouTube says: Our systems have detected unusual traffic from your computer network",1300);
				uh2.get(u2);
				return;
			}
			uh2.postdata="html="+encodeURIComponent(s)+"";
			uh2.get(u2);
		}
		uh2.parse=function(s){
			var m=JsonParse(s);
			if(m!=null){
				pq.curCh["json_url"]=m;
				autoQualStartPlay(pq.curCh);
			}
			else {
				Main.inf("YouTube err "+s,1300);
				is_loadpage(-1);
			}
		}
		if(0&&(app_cors||(Main.GL["remote"]>0&&Main.GL["remoteactive"]))){
			uh.remote=1;
			uh.get(u);
		}
		else uh2.getI(u2);
		return "assync";
	}
	else if(url.indexOf("delivembed.cc/embed/")>0||pq.curCh["menu_url"]=="delivembed")
	{
		var orig_url=url;
		var gurl=url;
		if(gurl.indexOf("?")>0) gurl=gurl.substr(0,gurl.indexOf("?"));
		var season=null;
		var episode=null;
		var mtc=url.match(/season=(.*?)(&|$|#)/);
		if(mtc!=null) {season=mtc[1];}		
		var mtc=url.match(/episode=(.*)$/);
		if(mtc!=null) {episode=mtc[1];}
		

		
		var pref=url.match(/^(https?):\/\/(.*?)\//);
		function delive_res(data){
			console.log(data);
			var k=0,url="";	
			for(var i in data){
				console.log("i="+i);
				var u1=data[i];
				var uB=pUrl(u1,pref[1]);
				if(platform=="android-device") {
					var u1=uB+"#OPT:Referer|"+gurl+"|User-Agent|"+ua_chrome+"|Origin|"+pref[1]+"://"+pref[2];
				}
				else {
					u1='curl "'+uB+'" -H "Referer: '+gurl+'" -H "Origin: '+pref[1]+'://'+pref[2]+'" -H "User-Agent: '+ua_chrome+'" -H "DNT: 1"';
				}
				
				data[i]={"url":u1,"audio":1};
				console.log(sQual[Main.GL['quality']]+80);
				if(url==""||(parseInt(i)>k && i<(sQual[Main.GL['quality']]+80))){
					console.log("set"+i);
					url=u1;						
				}
			}
			console.log(data);
			console.log("url "+k+"="+url);
			
			if(url =="") {stopMedia();Main.inf("_FPOshibka_ _FPparsingaVideossilki_!",2000);return;}
			if(platform=="android-device"){
				if(mini) play_mini(url);
				else {		pq.curCh["url"]=url;
				playMedia(pq.curCh);}
			}
			else{
				var xhrt3 = null;
				xhrt3 = new XMLHttpRequest();
				xhrt3.onreadystatechange = function () {
					if (xhrt3.readyState == 4) {
						var u=xhrt3.responseText.match(/^.*\.m3u8$/m)[0];
						console.log(u);
						uB=uB.replace(/(^.*\/)(.*)/,"$1");
						if(u.indexOf("http")!=0) u=uB+u;
						console.log(u);
						u='curl "'+u+'" -H "Referer: '+gurl+'" -H "Origin: '+pref[1]+'://'+pref[2]+'" -H "User-Agent: '+ua_chrome+'""';
						
						
						var xhrt4 = null;
						xhrt4 = new XMLHttpRequest();
						xhrt4.onreadystatechange = function () {
							if (xhrt3.readyState == 4) {
								s=xhrt4.responseText;
								s=s.replace(/^(^[^#].*)/gm,"http://"+Main.GL["remoteip"]+"/proxym3u8"+uB+"$1OPT:Referer--"+gurl+"--Origin--"+pref[1]+"://"+pref[2]+"OPEND:/");
								console.log(s);
								UrlRequestPost("http://195.88.208.101/obovse.ru/smarttv/hdrezka.php?id=post&n="+encodeURIComponent(u),"s="+encodeURIComponent(s),"sethls",request_id);
							}
						};
						console.log("delivembed "+url);
						xhrt4.open('GET', "http://"+Main.GL["remoteip"]+"/parserlink?"+encodeURIComponent(u), true);
						xhrt4.send();
					}
				};
				console.log("delivembed "+url);
				xhrt3.open('GET', "http://"+Main.GL["remoteip"]+"/parserlink?"+encodeURIComponent(url), true);
				xhrt3.send();
			}
		}
		if(season!=null){
			var xhr2 = new XMLHttpRequest();
			xhr2.onreadystatechange = function (){
				if (xhr2.readyState == 4){
					clearTimeout(asTimer);
					var f=JsonParse(xhr2.responseText);
					console.log(f);
					var ch=[];
					for(var i in f){
						//var link={};
						//for(var j in f[i]["urlQuality"]) link[j]="http:"+f[i]["urlQuality"][j];
						link=JsonSerialize(f[i]["urlQuality"]);
						if(!f[i].blocked) ch.push({"logo_30x30":f[i].poster.small,"title":f[i].name,"stream_url":gurl+"?episode="+link})
					}
					if(ch.length){
						data={"channels":ch};
						curPage.XML_URL=orig_url+"#stream_url";
						Main.getChannels(data, null, request_id);
					}
				}
			};				
		
			xhr2.open('GET', "https://api1569851172.delivembed.cc/contents/video/by-season/?id="+season+"&host=zombie-film.com-embed", true);
			xhr2.send();
			var atime=15000;
			asTimer=setTimeout(function(){xhr2.abort();is_loadpage(0);Main.inf('_FPPrevLimOzh_',1500,'yellow');},atime);
		}
		else if(episode!=null){
			delive_res(JsonParse(episode));
		}
		else if(app_cors||(Main.GL["remote"]>0&&Main.GL["remoteactive"])){
			statusbar(url, "link");
			if(Main.GL["remote"]>0&&Main.GL["remoteactive"]) url="http://"+Main.GL["remoteip"]+"/parserlink?"+encodeURIComponent(url);
			console.log(url);
			var xhr = new XMLHttpRequest();
			xhr.onreadystatechange = function (){
				if (xhr.readyState == 4) {
					try{
						var s=xhr.responseText;		
						if(s.match(/oneSeason/)){
							if(season==null){
								var m=s.replace(/\n/g,"").replace(/\r/g,"").match(/var app = .*?\((\{.*?)\);/);
								console.log(m);
								eval("try{v1="+m[1].replace("playerBase","\"\"").replace("adsConfig","\"\"")+"}catch(e){console.log(e);}");
								console.log(v1);
								var xhr2 = new XMLHttpRequest();
								xhr2.onreadystatechange = function (){
									if (xhr2.readyState == 4){
										clearTimeout(asTimer);
										var f=JsonParse(xhr2.responseText);
										console.log(f);
										var ch=[];
										for(var i in f){
											if(!f[i].blocked) ch.push({"title":"Season "+f[i].season+" "+f[i].name,"stream_url":gurl+"?season="+f[i].id})
										}
										if(ch.length){
											data={"channels":ch};
											curPage.XML_URL=orig_url+"#stream_url";
											Main.getChannels(data, null, request_id);
										}
										
									}
								};				
							
								xhr2.open('GET', "https://api1569851172.delivembed.cc/contents/season/by-franchise/?id="+v1["franchise"]+"&host=zombie-film.com-embed", true);
								xhr2.send();
								var atime=15000;
								asTimer=setTimeout(function(){xhr2.abort();is_loadpage(0);Main.inf('_FPPrevLimOzh_',1500,'yellow');},atime);
							}							
							
							return;
						}
						var data=s.match(/hlsList: (\{.*?\})/);
						if(data!=null) {data=JsonParse(data[1]);}					
						else {stopMedia();Main.inf("_FPOshibka_ _FPparsingaVideossilki_!",2000);return;}
						delive_res(data);
						return;
					}
					catch(e){
						stopMedia();Main.inf("_FPOshibka_ _FPparsingaVideossilki_! "+e.message,2000);return;
					}
				};
			};
			xhr.open('GET', url, true);
			xhr.send();			
		}
		else Main.inf("delivembed.cc - _FPNeobhodimRemoteFork_", 2000);
		return "assync";
	}
	else if(url.indexOf("cdnvideo.co/embed") > 0||url.match(/https?:\/\/[^\/]+\/embed\/\d+(\/|$)/))
	{
		if(app_cors||(Main.GL["remote"]>0&&Main.GL["remoteactive"])){
			statusbar(url, "link");
			if(Main.GL["remote"]>0&&Main.GL["remoteactive"]) url="http://"+Main.GL["remoteip"]+"/parserlink?"+encodeURIComponent(url);
			
			console.log(url);
			xhr = null;
			xhr = new XMLHttpRequest();
			xhr.onreadystatechange = function (){
				if (xhr.readyState == 4) {
					try{
						var s=xhr.responseText;		
						var data=s.match(/file:"(.*?)"/);
						if(data!=null) {
							console.log(data[1]);
							Main.YoutubeURL={};
							var regexp = new RegExp("(^|)(.*?)(http.*?)(,|$)","ig");
							var n=0;
							while ((ch=regexp.exec(data[1])) != null)
							{
								console.log(ch);
								var r=ch[2].match(/\d+/)[0];
								if(isNaN(r)) r=1;
								Main.YoutubeURL[r]={"title":r,"type":"","url":ch[3],"audio":1};
							}
							console.log(Main.YoutubeURL);
							autoQualStartPlay(mini);
							
							
							
							data=data[1].split(",");
						}					
						else {stopMedia();Main.inf("_FPOshibka_ _FPparsingaVideossilki_!",2000);return;}	
						

					}
					catch(e){
						stopMedia();Main.inf("_FPOshibka_ _FPparsingaVideossilki_! "+e.message,2000);return;
					}
				};
			};
			xhr.open('GET', url, true);
			xhr.send();
		}
		else Main.inf("cdnvideo.co - _FPNeobhodimRemoteFork_", 2000);
		return "assync";
	}
	else if(url.indexOf("ok.ru/video") > 0)
	{
		var video_id="";
		statusbar(url, "link");
		video_id = url.substr(url.indexOf('video/')+6);		
		if(video_id.indexOf("?") > 0) video_id = video_id.substr(0,video_id.indexOf("?"));
		if(video_id==""){Main.inf("_FPNevernayaSsilka_ ok!",1500);stopMedia();return;}
		//console.log("http://obovse.ru/smarttv/api.php?do=youtube2&box_client=lg&box_mac="+Main.mac+"&v="+video_id);"+localServ+"
		url="http://51.15.17.204/obovse.ru/smarttv/api.php?do=ok&box_client=lg&box_mac="+Main.mac+"&v="+video_id+"&box_hardware="+Main.hardware+"&initial="+box_client+"|"+Main.mac+"|"+Main.hardware+"|"+Main.serial+"|"+gnxu+"&box_server="+nServer+"&"+Math.random();;
		console.log(url);
		xhr = null;
		xhr = new XMLHttpRequest();
		xhr.onreadystatechange = function (){
			if (xhr.readyState == 4) {
				var data = JsonParse(xhr.responseText);			
				if(typeof data !="object"||data==null) {stopMedia();Main.inf("_FPOshibka_ _FPparsingaVideossilki_!",2000);return;}			
				url=xhr.responseText;
				console.log(url);			
				if(mini) {}
				else {		pq.curCh["url"]=url;
				playMedia(pq.curCh);}
			};
		};
		xhr.open('GET', url, true);
		xhr.send();
		
		return "assync";
	}
	else if(url.indexOf("rutube.ru/play/embed/") > 0||url.indexOf("rutube.ru/video/") > 0)
	{
		var video_id="";
		statusbar(url, "link");
		if(url.indexOf("embed") > 0)  video_id = url.substr(url.indexOf('embed/')+6);
		else video_id = url.substr(url.indexOf('video/')+6);
		if(video_id.indexOf("?") > 0) video_id = video_id.substr(0,video_id.indexOf("?"));
		if(video_id==""){Main.inf("_FPNevernayaSsilka_ rutube!",1500);stopMedia();return;}
		//console.log("http://obovse.ru/smarttv/api.php?do=youtube2&box_client=lg&box_mac="+Main.mac+"&v="+video_id);"+localServ+"
		url="http://185.158.114.122/obovse.ru/smarttv/api.php?do=rutube&box_client=lg&box_mac="+Main.mac+"&v="+video_id;
		console.log("rutube "+video_id);
		console.log(url);
		xhr = null;
		xhr = new XMLHttpRequest();
		xhr.onreadystatechange = function (){
		if (xhr.readyState == 4) {
			if(xhr.responseText.indexOf("[")==-1) {
			console.log(xhr.responseText);
			stopMedia();
			Main.inf(xhr.responseText,2000);
			return;
			}
			var data = JsonParse(xhr.responseText);			
			if(typeof data !="object"||data==null) {stopMedia();Main.inf("_FPOshibka_ _FPparsingaVideossilki_!",2000);return;}			
			Main.QualityURL=data;
			console.log(Main.QualityURL);

			var n=0;
			if(Main.GL['quality']>1) {
				for(var i=Main.QualityURL.length-1;i>=0;i--){
					if(Main.GL['quality']<=Main.QualityURL[i][2]-1) {
						n=i;
						break;
					}
				}
			}
			console.log("qual="+n);
			url=Main.QualityURL[n][1];
			console.log("qu="+url);
			if(mini) play_mini(url);
			else {		pq.curCh["url"]=url;
			playMedia(pq.curCh);}
			}
			
		};
		xhr.open('GET', url, true);
		xhr.send();
		
		return "assync";
	}
	else if(gV(pq.curCh,"menu_url")=="videocdn"||gV(pq.curCh,"menu_url")=="hdvb"){
		console.log("parse videocdn");
		var uh = uHelper.create();
		uh.parse=function(s){
			console.log("res ");
			var m=s.match(/data-config='(.*?)'/);
			if(m!=null){
				console.log(m[1]);
				var f=JsonParse(m[1]);
				if(f.hls.indexOf("//")==0) f.hls="http:"+f.hls;
				console.log(f.hls);
				if(pmode=="jw"&&!mini&&app_cors) {
					pq.curCh["url"]=f.hls;
					playMedia(pq.curCh);
				}
				else {
					Main.YoutubeURL={};
					for(var i in ["360","480","720"]) Main.YoutubeURL[i]={"title":i,"type":"","url":f.hls.replace("index.m3u8",i+"/index.m3u8"),"audio":1};
					console.log(Main.YoutubeURL);
					autoQualStartPlay(mini);	
				}	
			}
			else {Main.inf("_FPOshibka_ _FPparsingaVideossilki_ 2!",2000);stopMedia();return;}		
		}
		uh.get(url);
		return "assync";
	}
	else if(url.match(/\/serial\/[0-9]+/i)&&gV(pq.curCh,"menu_url")!="directlink"){
		console.log("parse tortuga serial");
		var uh = uHelper.create();

		uh.parse=function(s){
			console.log("res "+s);
			var m=s.match(/file:'(.*?)'/);
			if(m!=null){
				var f=JsonParse(m[1]);
				if(f!=null){
					console.log(f);
					uh.recurFolder(f,"",pq.curCh["title"]);
					data={"channels":uh.list};
					curPage.XML_URL=url+"#stream_url";
					Main.getChannels(data, null, request_id);
				}
				else {Main.inf("_FPOshibka_ _FPparsingaVideossilki_ 012!",2000);stopMedia();return;}		
			}
			else {Main.inf("_FPOshibka_ _FPparsingaVideossilki_ 011!",2000);stopMedia();return;}		
		}
		uh.get(url);
		return "assync";
	}
	else if(url.match(/\/vod\/[0-9]+/i)&&gV(pq.curCh,"menu_url")!="directlink"){
		console.log("parse tortuga");
		var uh = uHelper.create();
		uh.parse=function(s){
			console.log("res "+s);
			var m=s.match(/file:"(.*?)"/);
			if(m!=null){
				if(mini) play_mini(m[1]);
				else {
				pq.curCh["url"]=m[1];
				playMedia(pq.curCh);
				}
			}
			else {Main.inf("_FPOshibka_ _FPparsingaVideossilki_ 1!",2000);stopMedia();return;}		
		}
		uh.get(url);
		return "assync";
	}
	else if(url.match(/https?:\/\/yadi\.sk\/(i|d)\/.+/i)&&gV(pq.curCh,"menu_url")!="directlink"){
		console.log("parse yadisk");
		var uh = uHelper.create();
		uh.parse=function(s){
			var m=s.match(/"store-prefetch">.*?(\{.*?)<\/script/);			
			Main.YoutubeURL={};
			if(m!=null){
				var k=JsonParse(m[1]);
				if(k!=null){
					console.log(k);
					for(var z in k["resources"]){
						if(k["resources"][z]["videoStreams"]){
							var t=k["resources"][z]["videoStreams"]["videos"];
							for(var i in t){	
								console.log(t[i]["dimension"]);
								if(is_m3u8(url)) pstream=true;
								else pstream=false;										
								
								if(!mini&&handmode==null&&Main.GL['streamplayer']=="jw"&&t[i]["dimension"]=="adaptive"){
									Main.YoutubeURL={};
									pq.curCh["url"]=t[i]["url"];
									playMedia(pq.curCh);
									return;
								}
								else {
									if(gV(t[i]["size"],"height")>0)
										Main.YoutubeURL[t[i]["size"]["height"]]={"title":t[i]["dimension"],"type":"","url":t[i]["url"],"audio":1};	
								}
							}
						
						
							
						}
					}
					console.log(Main.YoutubeURL);
					autoQualStartPlay(mini);
				}
				else {Main.inf("_FPOshibka_ webpage yadisk!",2000);stopMedia();return;}		
			}
			else {Main.inf("_FPOshibka_ _FPparsingaVideossilki_ yadisk!",2000);stopMedia();return;}		
		}
		uh.remote=1;
		uh.get(url);
		return "assync";
	}
	else if(gV(pq.curCh,"menu_url")=="kodik"||url.match(/kodik.*\/video\/[0-9]+\/[0-9a-z]+\//i)){
		console.log("parse kodik");
		function kodik_start(u){
			statusbar(u, "link");
			var lc='curl -L "'+u+'" -H "Referer: https://we.kinokong.ws/" -H "Pragma: no-cache" -H "DNT: 1" -H "Accept-Encoding: deflate" -H "Accept-Language: ru,en;q=0.8,uk;q=0.6,bg;q=0.4" -H "User-Agent: '+ua_chrome+'" -H "Accept: text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8" -H "Cache-Control: no-cache" -H "Connection: keep-alive"';
			if(platform=="android-device"){
				var s=andr.cmd(lc);
				kodik_parse(s);
				return "assync";
			}
			xhr_abort=false;
			var xhr = new XMLHttpRequest();
			xhr.onreadystatechange = function (){
				if (xhr.readyState == 4){
					clearTimeout(asTimer);
					kodik_parse(xhr.responseText);
				}
			};
			if(Main.GL["remote"]>0&&Main.GL["remoteactive"]) {
				url="http://"+Main.GL["remoteip"]+"/parserlink?"+encodeURIComponent(lc);
			}
			else if(Main.series!="D"&&Main.series!="C"&&app_cors&&xhr_referer==3){		
				xhr.setRequestHeader("User-Agent", ua_chrome);
				xhr.setRequestHeader("Accept", "*/*");
				xhr.setRequestHeader("Accept-Encoding", "deflate");
				xhr.setRequestHeader("Referer", url);	
				//dnsconfirm(53,"_FPNeobhodimRemoteFork_"); updateRemote(); return "assync";
			}
			else{
				serv=["195.88.208.101","46.36.218.194","185.158.114.122"];
				url="http://"+serv[_.random(0,2)]+"/xhr.php?u="+encodeURIComponent(lc);
				if(cmdReload){
					cmdReload=false;
					url+="&refresh=true";
				}
			}
			
		
			xhr.open('GET', url, true);
			xhr.send();
			var atime=15000;
			asTimer=setTimeout(function(){xhr_abort=true;xhr.abort();Main.inf('_FPPrevLimOzh_',1500,'yellow');is_loadpage(0);},atime);
		}
		function kodik_parse(s){
			console.log("res ");
			var m=s.match(/iframe.src = "(.*?)"/);
			if(m!=null){
				console.log(m[1]);
				var v1=m[1].match(/\/video\/(\d+)\/(.*?)\/.*?\?(.*)$/);
				if(v1!=null){
					var obj = {};
					var pairs = v1[3].split('&');
					for(var i in pairs){
					    var split = pairs[i].split('=');
					    obj[decodeURIComponent(split[0])] = decodeURIComponent(split[1]);
					}
					console.log(obj);
					lc='curl "https://kodik.info/video-links" -H "Origin: https://kodik.info" -H "User-Agent: '+ua_chrome+'" -H "Content-Type: application/x-www-form-urlencoded; charset=UTF-8" -H "Accept: application/json, text/javascript, */*; q=0.01" -H "Referer: https:'+m[1]+'" -H "X-Requested-With: XMLHttpRequest" -H "DNT: 1" --data "d='+obj['d']+'&d_sign='+obj['d_sign']+'&pd='+obj['pd']+'&pd_sign='+obj['pd_sign']+'&ref='+encodeURIComponent(obj['ref'])+'&ref_sign='+obj['ref_sign']+'&bad_user=false&type=video&hash='+v1[2]+'&id='+v1[1]+'"';
					if(platform=="android-device"){
						var s=andr.cmd(lc);
						kodik_res(s);
						return "assync";
					}
					xhr_abort=false;
					var xhr = new XMLHttpRequest();
					xhr.onreadystatechange = function (){
						if (xhr.readyState == 4){
							clearTimeout(asTimer);
							kodik_res(xhr.responseText);
						}
					};
					if(Main.GL["remote"]>0&&Main.GL["remoteactive"]) {
						url="http://"+Main.GL["remoteip"]+"/parserlink?"+encodeURIComponent(lc);
					}
					else if(0&&Main.series!="D"&&Main.series!="C"&&app_cors&&xhr_referer==3){		
						xhr.setRequestHeader("User-Agent", ua_chrome);
						xhr.setRequestHeader("Accept", "*/*");
						xhr.setRequestHeader("Accept-Encoding", "deflate");
						xhr.setRequestHeader("Referer", url);	
						//dnsconfirm(53,"_FPNeobhodimRemoteFork_"); updateRemote(); return "assync";
					}
					else{
						serv=["195.88.208.101","46.36.218.194","185.158.114.122"];
						url="http://"+serv[_.random(0,2)]+"/xhr.php?u="+encodeURIComponent(lc);
						if(cmdReload){
							cmdReload=false;
							url+="&refresh=true";
						}
					}
					
				
					xhr.open('GET', url, true);
					xhr.send();
					var atime=15000;
					asTimer=setTimeout(function(){xhr_abort=true;xhr.abort();Main.inf('_FPPrevLimOzh_',1500,'yellow');is_loadpage(0);},atime);
			
				}
				else {Main.inf("_FPOshibka_ _FPparsingaVideossilki_ 1!",2000);stopMedia();return;}					
			}
			else {Main.inf("_FPOshibka_ _FPparsingaVideossilki_ 2!",2000);stopMedia();return;}	
		}
		function kodik_res(s){
			var f=JsonParse(s);
			console.log(f);
			Main.YoutubeURL={};
			if(f!=null){
				for(var i in f["links"]){
					var u1=f["links"][i][0]["src"];
					if(u1.indexOf("//")==0) u1="http:"+u1;
					Main.YoutubeURL[i]={"title":i,"type":"","url":u1,"audio":1};					
				}
				console.log(Main.YoutubeURL);
				autoQualStartPlay(mini);
			}
			else {Main.inf("_FPOshibka_ _FPparsingaVideossilki_ 3!",2000);stopMedia();return;}	
		}
		kodik_start(url);
		
		return "assync";
	}

	
	return url;
}
var confirmed={
	create: function(text,title,but,style) {
		var c=this;
		c.close(); 
    	c.title=title;
    	c.select=0;
    	if(but==null) but="_FPProdolzhit_|_FPOtmena_";
    	c.but=but.split("|");
    	c.fun0=function(){};
    	c.fun1=function(){};
    	if(title==null) title="_FPConfirm action_";
    	c.title=title;
    	c.template="<div style='background-color:#556266;;margin:0px 0px 0px 0px;overflow:hidden;'>"+
    		"<div id='confirmTitle' style='margin:5px;overflow:hidden;text-align:left;font-size: 122%;'>{title}</div>"+
    		"<div id='confirmText' style='margin:4px;overflow:hidden;text-align:center;'>{text}</div>"+
    		"<div id='confirmButtons' style='padding:"+css_w(3)+"px;text-align:right;height: "+css_wh(31)+"px;'>{buttons}</div>"+
    		"</div>";
    	c.render(text,style);
    	return c;
	},
	sel: function(n){
		var c=this;
		if(n=="++") c.select++;
		else if(n=="--") c.select--;
		else c.select=n;
		console.log(c.but);
		if(c.select<0) c.select=c.but.length-1;
		else if(c.select>=c.but.length) c.select=0;
		for(var i=0;i<c.but.length;i++){
			if(i==c.select) $_("dnsc"+i).style.backgroundColor='#307ebc';
			else $_("dnsc"+i).style.backgroundColor='transparent';
		}
	},
	click: function(n){
		var c=this;
		if(n!=null) c.select=n;
		handler="menu";
		if(c.select==0) c.fun0();
		else if(c.select==1) c.fun1();
		c.close();
	},
	render: function(text,style) {
		var c=this;
		var div = document.createElement('div');
		div.id="dnsconfirm";
		div.style.position="absolute";
		div.style.textAlign="center";
		div.style.border="";
		div.style.borderRadius="";
		div.style.fontSize=css_wh(22)+"px";
		div.style.zIndex="1";
		div.style.visibility="hidden";
		div.style.width=css_w(560)+"px";
		div.style.left=css_w(355)+"px";
		if(style=="fullscreen") style={"width":css_w(1250)+"px","height":css_wh(690)+"px","left":css_w(10)+"px","top":css_w(10)+"px","textAlign":"left","overflow":"hidden"};
		if(style!=null) for(var i in style) div.style[i]=style[i];
		if(text==null) {
			text="_FPOshibka_ _FPopredDns_!<br>  Смените днс или установите RemoteFork на PC или Android<br>_FPVseRavnoProdolzhit_?";
			if(uaJ=="android") {
				text="Установить RemoteFork.apk на это Android устройство?<br>Если Remotefork уже установлен то нажмите _FPOtmena_ и запустите его<br>Подробнее http://forkplayer.tv/smart-tv/remotefork/";
				c.but="_FPDownload RemoteFork_|_FPOtmena_";
			}
		}
	    if(box_low||box_low2) var st="";
	    else st="word-wrap: break-word;overflow-wrap: break-word;";
	    var buttons="";
	    for(var i=0;i<c.but.length;i++){
	    	 buttons+="<span id='dnsc"+i+"' class='cbutton' onmousemove=\"confirmed.sel("+i+");\" onclick=\"confirmed.click("+i+");\" style='background-color:red;'>"+c.but[i]+"</span>";
	    }
	    var inner=c.template.replace("{title}",c.title).replace("{text}",text).replace("{buttons}",buttons);//"<div style='background-color:#111111;margin:0px 0px 10px 0px;overflow:hidden;"+st+"'>"+text+"</div><div style='padding:0px 0px 3px 0px;text-align:center;'><span id='dnsc0' class='cbutton' onmousemove=\"confirmed.sel(0);\" onclick=\"confirmed.click(0);\">"+c.but[0]+"</span> <span id='dnsc1' class='cbutton' onmousemove=\"confirmed.sel(1);\" onclick=\"confirmed.click(1);\" style='background-color:red;'>"+c.but[1]+"</span></div>";
	    console.log("inner "+div);
		$_("main").appendChild(div);
	    $_inner("dnsconfirm",inner);
	    handler="confirm";
	    setTimeout(function(){
	    	handler="confirm";	
	    	var x=720-$_("dnsconfirm").offsetHeight;
	    	if(x<10) x=10;
	    	if(x>205) x=205;
	    	$_("dnsconfirm").style.top=x+"px";
	    	$_("dnsconfirm").style.visibility="visible";
	    	$_("main").onclick=function(){
	    		confirmed.click(1);
		    };
		 
	    },25);
	    c.sel(1);
		
	},
	close: function(){
		if($_("dnsconfirm")!=null) $("#dnsconfirm").remove();	
		$_("main").onclick="";
		console.trace();
	}
		
};
function dnsconfirm(mode,text,but){
	if(mode==15){
		confirmed.create("Для торрент ссылок magnet: torrent://  необходим Ace Stream или Torrserve, для torrentb64:// Ace Stream! Проверьте запущен ли Ace Stream на "+getip("acestream")+" или Torrserve на "+getip("torrserve")+"<br>Или пропишите правильный IP в Настройках приложения","Необходим Ace Stream или Torrserve","_FPNastroiki_ IP|_FPOtmena_").fun0=function(){
			oRequestUrl({"playlist_url":"about:settings","defaultSelect":24});
		};
	}
}


function sbrosok(noreload){
	try{
		pqrs();
		document.cookie ="";
	}
	catch(e){}
	try{
		for (var i in allfs) {
			Main.writeFile(allfs[i], "");
		}
		Main.writeFile("vk_audio_pl", "");
		Main.writeFile("vk_audio_sel", "");
			for (var key in localStorage) {
				localStorage.removeItem(key);
			}	
	}
	catch(e){Main.popUp(e);}
	Main.writeFileC("ID",Main.mac);
	Main.writeFile("ID",Main.mac);
	Main.writeFileC("IDS",Main.serial);
	Main.writeFile("IDS",Main.serial);
	Main.writeFileC("oID",oID);
	Main.writeFile("oID",oID);
	
	Main.setDefault();
	oInset[insetActive].history=[];
	insetActive=0;
	prev={};
	loadinfo("Сброс выполнен!");
	if(noreload==null) {
		Main.popUp("_FPSbrosVipolnenPerezpusk_...");		
		setTimeout('document.location.reload();	location.reload();',700);
	}
}

playUrl="",playUrlAudio="",playIdent="";
function play_mini(url){
	try{
	if(getSelect()<0) return;
	if(curCh("is_parent_lock")){			
		if(Main.Password!=Main.GL['passwordkey']){
			if(handler=="menu") stopMedia();
			return;
		}	
	}
	var elCh=curCh();
	var ident=getIdent();
	elCh["mini"]=1;
	elCh["url"]=url||curCh("stream_url");
	if(elCh["url"].indexOf("/hls/userencrypt/")>0) elCh["url"]=parse_urlm(pqelCh["url"]);
	if(!elCh["parser"]&&elCh["url"].indexOf("http")==0){
		playElement=elCh;
		playUrl=elCh["url"];
		FXMLPage.preStyle({"mini":1});
		videoLoad("on");
		if(gP().is_iptv>2) pstream=true;
		else pstream=false;
		setTimeout(function(){
			//$_("main").style.backgroundSize="1280px 453px";
			//$_("main").style.backgroundRepeat="no-repeat";
			//$_("main").style.backgroundPosition="0px 267px";
			if(platform=="sams"){
				if(is_m3u8(playUrl)==2 && -1 === playUrl.indexOf("COMPONENT=HLS")) playUrl += "|COMPONENT=HLS";
				
				if (Player.Sef) {
					Player.SefPlugin.Open('Player', '1.000', 'Player');
				    Player.SefPlugin.Execute('InitPlayer', playUrl);	    
				    Player.SefPlugin.OnEvent = 'Player.SefOnEvent';
				    Player.SefPlugin.Execute('StartPlayback', 0);
				    Player.SefPlugin.Execute('SetDisplayArea', 643, 340, 317, 200);
				}
				else {
			        if (Main.series=="C") {
			        	console.log("c plugin player:"+playUrl);
			            
			            Player.plugin.Play(playUrl);
			        } else {
			        	console.log("d plugin player:");
			        	Player.plugin.InitPlayer(playUrl);
			            if (Player.get3DMode() != 0) {
			                Player.plugin.SetPlayerProperty('2', '3', Player.get3DMode());
			            } else {
			                if (playUrl.indexOf('.mp3') > 0) {
			                	Player.plugin.SetPlayerProperty('2', '0', '0');
			                }
			            } 
			            Player.plugin.StartPlayback();
			        }
			        Player.plugin.SetDisplayArea(643, 340, 317, 200);
			    }
			}
			else{
				if(is_m3u8(playUrl)) pstream=true;
				else pstream=false;
				pmode=(pstream)?Main.GL['streamplayer']:Main.GL['player'];
				if(pmode=="tizen"){
					//if(ttmac) Main.popUp("start play mini", 1000);
					//setidprop("av-player", "mini");					
					$_("av-player").style.display="none";		
					//$_("av-player").style.zIndex="-2";
					
					try{
						webapis.avplay.stop();
						webapis.avplay.open(playUrl);
					}
					catch(e){
						Main.popUp("Error 1<br>"+e.message, 4000);
					}
					webapis.avplay.setListener({
		                onbufferingstart: function() {
		                    
		                },
		                onbufferingprogress: function(e) {},
		                onbufferingcomplete: function() {
		                    var trackInfo = webapis.avplay.getTotalTrackInfo();
		            		Player.tnum=0;
		            		Player.snum=0;
		            		Player.tnum_start=-1;
		            		Player.snum_start=-1;	            		
		            		 for (var i = 0; i<trackInfo.length; i++) {
		            			 if(trackInfo[i].type=="AUDIO") {
		            				 if(Player.tnum_start<0) Player.tnum_start=i;
		            				 Player.tnum++;
		            			 }
		            			 if(trackInfo[i].type=="TEXT") {
		            				 if(Player.snum_start<0) Player.snum_start=i;				 
		            				 Player.snum++;			 
		            			 }
		            		 }		            		 
		                },
		                onsubtitlechange: function(duration, text, type, attriCount, attributes) {
		                	clearTimeout(timerSub);
		                	$_("subtitle").style.display="block";
		                	$_inner("subtitle",text);
		                	timerSub=setTimeout('$_inner("subtitle","");',duration);
		            	},
		                onstreamcompleted: function() {                   
		                                 
		                },
		                oncurrentplaytime: function(currentTime) {		                	
		                	Player.cur_time=currentTime;
		                },
		                ondrmevent: function(e, f) {},
		                onerror: function(e, f) {
		                    
		                }
		            });
					//prepare API should be done after open API. 

					Main.a_num=1;
					Player.tnum=1;
					Main.s_num=0;
					Player.snum=0;					
					
					webapis.avplay.setDisplayRect(1292, 675, 628, 405);
					try{
					webapis.avplay.prepareAsync(function(e){
						webapis.avplay.play();
				        getVideoPlayInfo();
					}, function(e){stopMedia();Main.popUp(e.toString(), 2500);});
					}
					catch(e){Main.popUp(e.toString(), 2500);}
				}
				else if(uaJ=="dune"){
					setidprop("dune-api","mini");
					stb.play(playUrl);
				}
				else if(pmode=="media"){
					video.style.display="none";
					
					setidprop("jw","mini");
					
					$_("jw").style.display="block";
					if(uaJ=="lg"||uaJ=="lgw"||uaJ=="lgw2") var type="application/x-netcast-av";
					else type="video/mpeg";
					if(uaJ=="ph")  type="application/vnd.apple.mpegurl";
					if((uaJ=="lg"||uaJ=="lgw"||uaJ=="lgw2")&&Main.series!="LW") var opt='onPlayStateChange="$_(\'loading\').style.display=\'none\';" preBufferingTime="8" ';
					else opt='';
					$_inner("jw",'<object type="'+type+'" '+opt+'data="'+playUrl+'" width="100%" height="100%" id="media" autostart="true" downloadable="false"></object>');
					media=$_("media");
					setTimeout("media.play(1);",200);
				}
				else if(pmode=="html5"||pmode=="ifrhtml5"){
					setidprop("video","mini");
					video=$_("video");
					video.style.display="block";
					$_("jw").style.display="none";
					video.src=playUrl;
					if(uaJ=="lg"||uaJ=="lgw"||uaJ=="lgw2") var type="application/x-netcast-av";
					else type="video/mp4";
					video.type=type;
					video.autoplay=true;
					video.play();
				}
				else if(pmode=="jw"){
					try{
						$_("video").style.display="none";
						$_("jw").style.display="block";
						jwplayer.key="qcXu/ZrwbXbRPW/tm47rDKqkZXcp1nsBqUuuGEoWKok=";
						var jwtype=(is_m3u8(playUrl)==2?"m3u8":"m4v");
						console.log("JW start mini "+jwtype);
						jwplayer("jw").setup({
						    "file": playUrl,
						    type: jwtype,
						    autostart: true,
						    androidhls: false,
						    hlsjsdefault: (jwtype=="mp4"?false:true),
						    stretching:optScreenJWE[Main.GL["xmode"]],
						    "skin" : {
						        "url":_img("http://staticdata.appfxml.com/staticfiles/fimg/skin_mini.css"),
						        "name": "myskin"
						    }
						});	
						setidprop("jw","mini");
					}
					catch(e){
						Main.popUp("Error JW<br><br>"+e.message, 4000);
					}
				}
				
			}
			
		},40);
		
	}
	
	}
	catch(e){
		console.log(e);
		Main.popUp(e.message,5000);
	}
}
function replaceArray(s, find, replace) {
	  var replaceString = s;
	  for (var i = find.length-1; i >=0 ; i--) {
		    replaceString = replaceString.replace(find[i], replace[i]);
		    replaceString = replaceString.replace(find[i], replace[i]);
		    replaceString = replaceString.replace(find[i], replace[i]);
		    replaceString = replaceString.replace(find[i], replace[i]);
	  }
	  return replaceString;
	};
function replaceArrayG(s, find, replace) {
	  var replaceString = s;
	  for (var i = find.length-1; i >=0 ; i--) {
		  while(replaceString.indexOf(find[i])!=-1) replaceString = replaceString.replace(find[i], replace[i]);
	  }
	  return replaceString;
};	
function parse_urld(u){
	var f=["shtorm","tv","live",".m3u8","hls","streaming","udp",":1",":8"];
	var t=["shipset","fp_tv","fp_live","_translation.m3u8","live_hlsstream","streamtving","live/udp/xy",":8081/streamudp/",":8088/streamudp/"];
	return replaceArray(u,t,f);	
}
function parse_urlm(u,m){	
	var orig_u=u;
	u=u.replace(".m3u8","");
	console.log("parse_urlm "+u);
	if(u.indexOf("/hls/userencrypt/")>0){
		u=u.split("/hls/userencrypt/")[1];
		var t=["aHR0cDovL","=","S","z","M","b","1"];
		var md=md5(ipG+Main.mac);
		var f=[];
		for(var i=0;i<7;i++) f[i]=md.substr(i*4,4);
		var s=replaceArrayG(u,f,t);
		var p=atob(s).split("-9-");
		console.log(p);
		if(typeof p[1]=="undefined") {
			Main.popUp("Error decode link! Please restart application. Your ip: "+ipG, 2000);
			return "";
		}
		else if(p[1].indexOf(gP().XML_URL.split("#CAT=")[0])==0&&p[1].indexOf(Main.mac)>0) return p[0];
		else {
			Main.popUp("Error decode this link! Please restart application. Your ip: "+ipG, 2000);
			return "";			
		}
	}
	else{
		u=u.substr(28);
		var f=["shorted","translation","5HtRyF","6TrEdS","LKKfr","LJJlMn","HGGffR"];
		var t=["aHR0cDovL","=","S","F","M","b","0"];
		var s=replaceArrayG(u,f,t);
		p=atob(s).split("-9-");
	}
	//
	
	if(m) return p[0];
	if(typeof p[3]!="undefined"){
		//return orig_u;
	}
	
	if(typeof p[1]!="undefined"){
		if(p[1].indexOf(gP("XML_URL"))==0&&p[1].indexOf(Main.mac)>0) return p[0];
		else return orig_u;
	}
	return p[0];
}

function imgonload(t){	
		videoLoad("off",Math.random());		
		statusbar("off");
		console.log(t.width);
		var x=t.width;
		var y=t.height;
		var ratioX=x/innerW;
		var ratioY=y/innerH;
		if(y/ratioX>720) t.height=y/ratioY;
		else t.width=x/ratioX;
		//t.height=y/ratio;
		t.style.visibility='visible';
		if(vk_audioplayer&&$_("vk_audio").style.zIndex=="0") {
			$_("vk_audio").style.zIndex="-5";
			$_("vk_audio").style.display="none";
		}
}
var slideTimer,slide_mode=5000,timeoutWork,listener;
function startslide(){
	clearTimeout(slideTimer);
	slideTimer=setTimeout(function(){
		console.log(handler);
		if(parseInt(getSelect())+1<gP().channels.length){
			oInset[insetActive].focused(parseInt(getSelect())+1);
			if(is_img(curCh("stream_url"))||curCh("type")=="img"){
				$_("jwmedia").src=curCh("stream_url");
				startslide();
			}
			else stopMedia();		
		}
		else {
			if(parseInt(Main.GL['next'])==3) {
				setSelect(-1);
				startslide();
			}
			else stopMedia();	
		}
		
	},slide_mode);	
}
function eventerrvideo(){
	if(is_rek&&rek_url!="") {
		console.log(event);
		err_rek("errloadfile"+uaJ);
		return;
	}
	if(handler=="menu"||rek_url!=""||terminated) return;
	if(getCur()==0) gP().sendStat(0);
	if(Main.GL["timeoutiptv"]>55) return;
	if((!pstream||is_vod(playUrl))&&getCur()>0) {
		setTimeout("easystop();	renderPlayer(); loadDataSrc('"+playUrl+"',true,"+getCur()+");",2500);
		Playerinf("_FPSoedineniePrervano_!"+getCur()+playUrl);	
		return;
	}
	iptv_retry++;
	if(pstream&&!is_vod(playUrl)&&iptv_succed){
		easystop(1);	
		renderPlayer();
		setTimeout("loadDataSrc(playUrl,true);",500);
		Playerinf("_FPOshibka_! _FPPodkluchenie_ "+iptv_retry+"...");
		return;
	}
	if(iptv_retry>3) {
		stopMedia();
	}
	else{
		if(!plmini_on) {
			t=" _FPpodklucheniya_";			
			lifeN=0;
			lifeSec=-1;
			videoLoad("on");
			easystop(1);
			renderPlayer();
			//Main.popUp(playUrl);
			playUrl=streamnum(playElement["url"],1);
			loadDataSrc(playUrl,true);
			Playerinf("_FPOshibka_"+t+"! _FPPodkluchenie_  "+(iptv_retry+1)+"...");
		}
	}
}
var stp="",fhd=false,sound=null,soundt=null,soundn=0;
function audioplay(url){
	if(url.indexOf("http")!=0||(handler!="player"&&handler!="qual")||stopped||playUrlAudio=="") return;
	try{
		sound = new Audio(playUrlAudio);
	    sound.addEventListener("error", function(e) { 
	               Main.popUp("Audio err: "+e.currentTarget.error.code,500); 
	               if(e.currentTarget.error.code>1&&e.currentTarget.error.code<4){
	            	   sound=null;
	            	   clearTimeout(soundt);
	            	   soundt=setTimeout("audioplay(playUrlAudio);",1500);
	               }
	            });
	    sound.load();
		sound.addEventListener('loadedmetadata', function() {
			console.log('loadedmetadata');
			if(!stopped){
				soundn=2;
				sound.currentTime=getCur();
				sound.play();
			}
		}, false);	
	}
	catch(e){
		Main.popUp("Not support js audio<br>"+e.message, 1200);
	}
}
var rek_curtime=0,rek_totaltime=0,rek_curtimeint,rek_sel=1;
function rekBox(text,rek_curtime){
	if(is_rek) {
		$_("playerBottom").style.height=css_wh(20)+"px";
		$_("playerBottom").style.top=css_wh(innerH-11)+"px";
		if(rek_sel<0) rek_sel=1;
		else if(rek_sel>1) rek_sel=0;
		if(text!=null){
			$_("rek_button2").style.display="block";
			$_inner("rek_button2", text);
		}
		else if(Point["ClickThrough"]!=""&&typeof Point["linkTxt"]!="undefined"&&rek_type!="buzolla"){
			$_("rek_button1").style.display="block";
			if(Point["linkTxt"].split("%").length>4) Point["linkTxt"]=decodeURI(Point["linkTxt"]);
			$_inner("rek_button1", "<b>Перейти по ссылке</b><br>"+Point["linkTxt"]);
		}
		else $_("rek_button1").style.display="none";
		if($_("rek_button1").style.display=="none") rek_sel=1;
		if(rek_sel==0){
			$_("rek_button1").style.border="4px solid white";
			$_("rek_button2").style.border="1px solid gray";
		}	
		else if(rek_sel==1){
			$_("rek_button1").style.border="1px solid gray";
			$_("rek_button2").style.border="4px solid white";
		}		
	}
	else{
		$_("playerBottom").style.top="76%";
		$_("playerBottom").style.height="158px";
	}
}
var plDesc=0;
function loadDataSrc(url,m,start,jwtype)
{
	//url="http://stream-gw.futuron.tv/streamer/mp4//46/98/4698FEC51DEB3787868C685AF672EF74701C3703.h.0.mp4";
	console.log("orig="+url);
	//if(ttmac) Main.popUp("plmini2="+plmini_on, 1000);
	if(start==null)  startM=0;
	try{
		if(url.indexOf("md5hash")!=-1) {
			is_loadpage(-1);
			stopMedia(true);
			Main.inf("Unparsed md5hash, _FPNeobhodimRemoteFork_",2000);
			if(Main.GL['remote']>0) updateRemote();
			return;
		}
	var curPage=gP();
	is_loadpage(0);
	showPlayer();
	triggerHide();
	if(url=="description"){
		plDesc=0;
		$_("loading").style.display="none";
		$_inner("infPl","TEXT");
		console.log("IS DESC");
		playUrl=url;
		paused=false;
		video.style.display="none";
		$_("jw").style.display="block";
		var b="<div style='background-color:#ccc;padding:15px;'>"+playElement["description"]+"</div>";
		$_inner("jw",b);
		statusbar("off");
		return;
	}
	else if(is_img(url)||gV(playElement,"type")=="img"){
		console.log("IS IMG");
		playUrl=url;
		if(url.indexOf("image/")==0) url=url.substr(6);
		//else if(url.indexOf("/")==0&&Main.build>=7) url="data:image/png;base64,"+andr.exec(JSON.stringify({"type":"read64","url":url}));
		paused=false;
		console.log("is img "+url);
		video.style.display="none";
		$_("jw").style.display="block";
		$_inner("infPl","IMAGE");
		var b="<div style='width:100%;height:100%;text-align:center;background-color:black;'><img id='jwmedia' style='visibility:hidden;' onload='imgonload(this);' src='"+url+"' align='center' /></div>";
		$_inner("jw",b);
		if(rek_url=="") startslide();
		else if(is_rek){
			
			rekBox();
			if(Point["Duration"]!=""&&!isNaN(Point["Duration"])) rek_totaltime=Point["Duration"];
			else rek_totaltime=3;
			if(rek_totaltime>600) rek_totaltime=600;
			rek_curtime=0;
			rek_curtimeint=setInterval("console.log('rekimg interval '+rek_curtime); if(is_rek) getVideoPlayInfo(++rek_curtime,"+rek_totaltime+"); else clearInterval(rek_curtimeint);",1000);
			
			//setTimeout("if(is_rek) endvideo();",tm*1000);
		}
		return;
	}
	else rekBox();
	try{
	if(vk_audioplayer) {
		if($_("vk_audio").style.display=="block"){
			$_("vk_audio").style.zIndex="-2";
			$_("vk_audio").style.display="none";
			$_("vk_play_button").style.display="block";
			vk_audio_stop();
		}
	}
	vk_hideaudio();
	}
	catch(e){}
	lastViewUrl2=lastViewUrl;
	lastViewUrl=url;
	if(url.indexOf("sess-")>0) url=url.replace(/\/sess-.{38}\//,"/videos/");

	if(url.indexOf("udp://")==0&&Main.GL["udp"]!=""&&Main.GL["udp"]!=undefined){
		url=url.replace("udp://@","http://"+Main.GL["udp"]+"/udp/").replace("udp://","http://"+Main.GL["udp"]+"/udp/");
	}
	if(url.indexOf("rtp://")==0&&Main.GL["udp"]!=""&&Main.GL["udp"]!=undefined){
		url=url.replace("rtp://@","http://"+Main.GL["udp"]+"/rtp/").replace("rtp://","http://"+Main.GL["udp"]+"/rtp/");
	}
	//Main.mac=="001a791e43d4"&&
	if(uaJ=="mag"&&url.indexOf("ffrt")==-1&&is_m3u8(url)) url="ffrt2 "+url;

	if(url.indexOf("acestream://")==0){
		url="http://"+getip("acestream")+"/ace/manifest.m3u8?id="+url.replace("acestream://","")+"";
		
	}
	if(url.indexOf("#AUDIO=")>0){
		playUrl=url.split("#AUDIO=")[0];
		playUrlAudio=url.split("#AUDIO=")[1];
		
		audioplay(playUrlAudio);
	}
	else playUrl=url;
	end_ok=false;
	paused=false;
	console.log("stopped false");
	stopped=false;
	curTime=0;
	terminated=false;
	if(url.indexOf("/opt")==0){
		
	}
	else if(url.indexOf("/dtv/usb/")==0){
		url=url.replace("$USB_DIR/");
	}
	else if(url.indexOf("/")==0&&platform=="android-device"&&!pmode.match(/manual|media|vimu/)){		
		//url="file://"+url;
		console.log("andr url="+url);
	}
	else if(url.indexOf("/")==-1){
		stopMedia();
		Main.inf("_FPNevernayaSsilka_",1200);
		return;
	}
	//if(ttmac) Main.popUp("plmini2="+plmini_on+" "+url,4000);
	if(rek_url=="") {
		//console.log("--START WORK--");
		clearTimeout(timeoutWork);
		timeoutWork=setTimeout(function(){
			//console.log(curTime+" WORK "+totalTime);
			if((curTime==0||isNaN(curTime))&&(totalTime==0||isNaN(totalTime))) gP().sendStat(0);
	},28000);
	}
	console.log("XU = "+curPage.XML_URL);
	console.log("pmode = "+pmode);
	console.log("is_m3u8(playUrl) = "+is_m3u8(playUrl));
	console.log(url);
	sethash(playUrl);
	if(pmode=="playerjs"){
		$_("video").style.display="none";
		$_("jw").style.display="block";
		if(gV(playElement,"type")=="iframe"){
			$_inner("jw",'<iframe id="playerjs2" style="z-index:2;height:100%;width:100%;margin:0px; padding:0px;" allow="autoplay" sandbox="allow-scripts allow-same-origin" frameborder="0" '+
				'src=\'javascript:d=document;d.clear();\'></iframe>');
			setTimeout(function(){
			$_("playerjs2").src="javascript:d=document;d.clear();d.open();" +
			"d.write(\"<!DOCTYPE html><html>"+
			"<body style=\\\"width:"+innerW+"px;height:"+innerH+"px;overflow: hidden;\\\">" +
			"<script>" +				
			//"document.addEventListener(\\\"keydown\\\",window.top.keyHandlerPress,false);" +
			"var $=parent.$;" +
			"function jwonload(){parent.$_(\\\"jw\\\").style.zIndex=\\\"2\\\";setTimeout(\\\"parent.uplayer[parent.pmode].play();\\\",5500);parent.statusbar(\\\"off\\\");}"+
			"</script>" +
			"<iframe onload=\\\"jwonload();\\\" allow=\\\"autoplay\\\" sandbox=\\\"allow-scripts allow-same-origin\\\" style=\\\"width:100%;height:100%;margin: 0px; border:none;\\\" id=\\\"playerjs\\\" src=\\\""+url.replace("#playerjs","")+"\\\" />"+
			"</body>"+
			"</html>\");d.close();";},150);
		}
		else $_inner("jw","<iframe allow='autoplay' onload='$_(\"jw\").style.zIndex=\"2\";setTimeout(\"uplayer[pmode].play();\",9500); ' style='width:100%;height:100%;margin-top: 0px; border:none;' id='playerjs' src='"+url.replace("#playerjs","")+"' />");
	
	}
	else if(pmode=="jw"){
		try{
			$_("video").style.display="none";
			$_("jw").style.display="block";
			jwplayer.key="HY8B2VALIOA/I+mqBXK+3/Jz9OQkc+4GJMvoKWJoV8GFT9Dr";
			if(!jwtype) jwtype=(is_m3u8(playUrl)==2?"m3u8":"m4v");
			console.log("JW start  "+jwtype);
			Playerinf("jws:"+jwtype);
			function getJWtype(){
				if(typeof curPage.global["allvast"]=="object") return null;
				else return jwtype;
			}
			function getJWadv(){
				if(typeof curPage.global["allvast"]=="object") return curPage.global["allvast"];
				else return {};
			}
			jwplayer("jw").setup({
			    "file": url,
			    "height": "100%",
			    "width": "100%",
			    "type": getJWtype(),
			    "autostart": true,
			    "androidhls": Main.build>=7?true:false,
			    "hlsjsdefault": (jwtype=="mp4"?false:true),
			    "stretching":optScreenJWE[Main.GL["xmode"]],
			    "skin" : {
			        "url":_img("http://staticdata.appfxml.com/staticfiles/fimg/skin.css"),
			        "name": "myskin"
			    },
			    "advertising":getJWadv()
			});
			
			jwplayer().on('firstFrame', function() {
				console.log("firstFrame "+start);
				statusbar("off");
				if(start!=null) jwplayer("jw").seek(start);
				});
			jwplayer("jw").on("adBreakEnd", function(event){
				
			});
			jwplayer("jw").on('complete',function(){console.log("jw complete");endvideo();});
			jwplayer("jw").on('time',function(){getVideoPlayInfo();});
			jwplayer("jw").on("error", function(event){
				console.log(event);
				html5error(event);
				});
			jwplayer("jw").on("setupError", function(event){
				console.log("jw setupError");
				console.log(event.message);
				if(event.message=="No playable sources found"&&jwtype!="mp4"){
					loadDataSrc(playUrl, true, null,"mp4")
				}
				else html5error(event);
			});
			jwplayer("jw").on("all", function(event){
				//console.log("jw all"); console.log(typeof event); console.log(event);
			});
			jwplayer("jw").on("buffer", function(b){console.log("jw buffer");console.log(b);buffering();});
			setidprop("jw",0);
			jwplayer("jw").pause();
			jwplayer("jw").play();
		}
		catch(e){
			Main.popUp("Error JW<br><br>"+e.message, 4000);
		}
	}
	else if(platform=="sams"&&pmode=="media"){
		if(gV(playElement,"chat").indexOf("http")==0) {
			$_("chat").style.display="block";
			setTimeout(function(){
				if($_("chat").innerHTML.indexOf(playElement["chat"])==-1) $_inner("chat","<iframe src='"+playElement["chat"]+"' width=280 height=720></iframe>");
			},12000);
		}
		else {
			$_("chat").style.display="none";
		}		
		iptv_succed=false;	
		$_("video").style.display="none";
		$_("jw").style.display="none";	
		if(Main.mac=="38d5471983da") return;
		pluginAPI.setOffScreenSaver();
		pluginAPI.setOffIdleEvent();
		Player.w=0;
		Player.h=0;
		Player.change=false;		
		if(is_m3u8(playUrl)==2 && -1 === playUrl.indexOf("COMPONENT=HLS")) {
			playUrl +="|COMPONENT=HLS";			
			//Main.popUp(playUrl);
		}
		if (Player.Sef) {
			Player.SefPlugin.Execute('SetDisplayArea', 0, 0, 960, 540);
		} else {
			Player.plugin.SetDisplayArea(0, 0, 960, 540);
		};	
		Main.a_num=1;
		Player.tnum=1;
		if (playUrl.indexOf('.mp3') ==-1) {
		    Player.SetBuffer();
	    }
		if(!plmini_on){
			if (Player.Sef) {
				console.log("sef player:");
				if(start==null) start=0;
				Player.SEFPlay(playUrl, start);
		    } else {
		        if (Main.series=="C") {
		        	console.log("c plugin player:"+playUrl);
		            
		            Player.plugin.Play(playUrl);
		        } else {
		        	console.log("d plugin player:");
		        	Player.plugin.InitPlayer(playUrl);
		            if (Player.get3DMode() != 0) {
		                Player.plugin.SetPlayerProperty('2', '3', Player.get3DMode());
		            } else {
		                if (playUrl.indexOf('.mp3') > 0) {
		                	Player.plugin.SetPlayerProperty('2', '0', '0');
		                }
		            } 
		            if(Main.GL["timeoutiptv"]>49) Player.plugin.SetInitialTimeOut(Main.GL["timeoutiptv"]);
		          //  Player.plugin.SetPlayerProperty('3', 'User-Agent:', 'Mozilla/5.0');
		            Player.plugin.StartPlayback();
		        }
		    }
			Playerinf("_FPPodkluchenie_.");
		}
		else{
			$_("bcg1").style.display="none";
			$_("bcg2").style.display="none";
			console.log("bcg off");
			plmini_on=false;
			Player.setSize(Main.GL['xmode']);
		}
	}
	else{
		if(uaJ=="dune"&&pmode=="media"){
			try{
				setidprop("dune-api",0);
				if(plmini_on) {
					plmini_on=false;
					return;
				}
				console.log("jw none");
				$_("dune-api").style.zIndex="1";
				$_("video").style.display="none";
				$_("jw").style.display="none";
				}
				catch(e){
					console.log(e);
					Main.popUp("Error 1<br>"+e.message, 4000);
				}
				triggerHide();
				stb.play(url);
				magpropv();
				//var s=Main.readFileC("mp");
				//if(s!="") magpropv(s);
				return;
		}
		if(uaJ=="mag"&&pmode=="media"){
				$_("video").style.display="none";
				$_("jw").style.display="none";
				if(start) startM=start;
				try{
					stb.SetCustomHeader('User-Agent: '+ua_chrome);
				}
				catch(e){
					console.log(e);
					Main.popUp(e.message, 1500);
				}
				stb.Play(url);
				stb.SetPIG(1,0,0,0);
				magpropv();
				return;
		}
		if(platform=="android-device"&&pmode.match(/manual|media|vimu/)){			
				if(Main.build>=7){
					var ex={"type":"video","player":pmode,"header":{},"title":gV(playElement,"title"),"url":url};
					if($_("epg_full").style.display!="none") ex["title"]=$_("epg_full").innerHTML.replace(/<br>/g,"\n").replace(/<.*?>/g,"");
					andr.exec(JsonSerialize(ex));
				}
				else{
					andr.cmd("video"+url);
				}
				return;
		}
		if(pmode=="tizen"){
			try{
				$_("video").style.display="none";
				$_("jw").style.display="none";
				setidprop("av-player", 0);
				//if(ttmac) Main.popUp("pl_mini="+plmini_on, 2500);
				$_("av-player").style.display="block";
				$_("av-player").onmousemove=function(event){
		    		showPlayer();
		    		triggerHide();
		    	};
		    	if(!plmini_on){
					try{
						webapis.avplay.stop();
						webapis.avplay.open(url);
					}
					catch(e){
						Main.popUp("Error 1<br>"+e.message, 4000);
					}
					webapis.avplay.setListener({
		                onbufferingstart: function() {
		                	iptv_succed=1;
		                    Playerinf("_FPZagruzka_.");
		                },
		                onbufferingprogress: function(per) {
		                	lifeN=0;
		                	videoLoad("on",getCur());
		                	if(playUrlAudio!="") sound.pause();
		                	Playerinf("_FPZagruzka_. "+per+"%");
		                  	//if(ttmac) Main.popUp(e.toString(), 1000);
		                },
		                onbufferingcomplete: function() {
		                    Playerinf("");
		                    videoLoad("off",Math.random());    	
		                    var trackInfo = webapis.avplay.getTotalTrackInfo();
		            		Player.tnum=0;
		            		Player.snum=0;
		            		Player.tnum_start=-1;
		            		Player.snum_start=-1;	            		
		            		 for (var i = 0; i<trackInfo.length; i++) {
		            			 if(trackInfo[i].type=="AUDIO") {
		            				 if(Player.tnum_start<0) Player.tnum_start=i;
		            				 Player.tnum++;
		            			 }
		            			 if(trackInfo[i].type=="TEXT") {
		            				 if(Player.snum_start<0) Player.snum_start=i;				 
		            				 Player.snum++;			 
		            			 }
		            		 }
		            		 setTimeout("setProp("+Main.GL['xmode']+");", 300);
		            		 triggerHide(600);
		                },
		                onsubtitlechange: function(duration, text, type, attriCount, attributes) {
		                	clearTimeout(timerSub);
		                	$_("subtitle").style.display="block";
		                	$_inner("subtitle",text);
		                	timerSub=setTimeout('$_inner("subtitle","");',duration);
		            	},
		                onstreamcompleted: function() {                   
		                	setTimeout("setProp("+Main.GL['xmode']+");", 300);             
		                },
		                oncurrentplaytime: function(currentTime) {
		                	//if(ttmac&&Math.random()>0.8) Main.popUp("cur "+currentTime+"<br>tot "+getTotal(), 500);
		                	Player.cur_time=currentTime;
		                },
		                ondrmevent: function(e, f) {},
		                onerror: function(e, f) {
		                    Main.popUp("Err video:"+e.toString()+f.toString(), 2500);
		                    eventerrvideo();
		                }
		            });
					//prepare API should be done after open API. 
	
					Main.a_num=1;
					Player.tnum=1;
					Main.s_num=0;
					Player.snum=0;
		    	}
		    	else{
			    	$_("bcg1").style.display="none";
					$_("bcg2").style.display="none";
					console.log("bcg off");
		    	}		    	
				webapis.avplay.setDisplayRect(0, 0, 1920, 1080);
				if(!plmini_on){
					try{
					webapis.avplay.prepareAsync(function(e){
						webapis.avplay.play();
				        //Playerinf("Current state: " + webapis.avplay.getState());
				        getVideoPlayInfo();
	            		webapis.avplay.setSilentSubtitle(true);
					}, function(e){
							Playerinf("Error: "+e.toString());
							eventerrvideo();
							
						});
					}
					catch(e){Main.popUp(e.toString(), 2500);}
				}
				else plmini_on=false;
			
			}
			catch(e){
				//Main.popUp("Error 2<br><br>"+e.message, 4000);
			}
		}
		console.log("load data src pmode="+pmode);		
		if(pmode=="download") {
			document.location=url;
			return;
		}	
		try{
		if(pmode=="media"){
			setidprop("jw",0);
			try{setidprop("media",0);}catch(e){}
		}
		else setidprop("video",0);
		if(plmini_on) {
			plmini_on=false;
			return;
		}
		if(pmode=="extmedia"||pmode=="exthtml5") {
				prev[curPage.XML_URL]["select"]=select;
				Main.writeFile("prev",JsonSerialize(prev));
				document.location=fshomeurl+"?pmo"+"de="+pmode.substr(3)+"&extmode&video="+escape(url);
				return;
		}
		else if(pmode=="media"||pmode=="ext"){
			if(gV(playElement,"chat").indexOf("http")==0) {
				setidprop("jw",1);
				$_("chat").style.display="block";
				setTimeout(function(){
					if($_("chat").innerHTML.indexOf(playElement["chat"])==-1) $_inner("chat","<iframe src='"+playElement["chat"]+"' width=280 height=720></iframe>");
				},12000);
			}
			else {
				$_("chat").style.display="none";
				setidprop("jw",0);
			}		
			if(plmini_on) {
				try{media.play(0);}catch(e){}
				$_inner("playermini","");
				$_("playermini").style.display="none";
				$_("bcg1").style.display="none";
				$_("bcg2").style.display="none";
				plmini_on=false;
			}
			video.style.display="none";
			$_("jw").style.display="block";
			
			
			if(pstream&&(uaJ=="lg"||uaJ=="lgw"||uaJ=="lgw2")) var type="application/x-netcast-av";
			else type="video/mpeg";
			if((uaJ=="lg"||uaJ=="lgw"||uaJ=="lgw2")&&Main.series!="LW") var opt='onPlayStateChange="$_(\'loading\').style.display=\'none\';" preBufferingTime="8" ';
			else opt='';
			//console.log(type);
			var chl=Main.readFile("mlang");
			if(chl!="") if(typeof optLang[chl]!="undefined") if(chl>0) {
				optLangSel=chl;
				opt+=' audioLanguage="'+optLang[optLangSel]+'"';
			}
			
			if(uaJ=="ph") {
				if(pstream) type="application/vnd.apple.mpegurl";
			}
			$_inner("jw",'<object type="'+type+'" '+opt+'data="'+url+'" width="100%" height="100%" id="media" autostart="true" downloadable="false"></object>');
			media=$_("media");
			setTimeout("media.play(1);",200);
		}
		else if(pmode=="html5"||pmode=="ifrhtml5"){
			if(gV(playElement,"chat").indexOf("http")==0) {
				setidprop("video",1);
				$_("chat").style.display="block";
				setTimeout(function(){
					if($_("chat").innerHTML.indexOf(playElement["chat"])==-1) $_inner("chat","<iframe src='"+playElement["chat"]+"' width=280 height=720></iframe>");
				},12000);
			}
			else {
				$_("chat").style.display="none";
				setidprop("video",0);
			}
			if(plmini_on) {
				video.src="";
				$_inner("playermini","");
				$_("playermini").style.display="none";
				$_("bcg1").style.display="none";
				$_("bcg2").style.display="none";
				plmini_on=false;
			}
			
			if(pstream&&(uaJ=="lg"||uaJ=="lgw"||uaJ=="lgw2")) var type="application/x-netcast-av";
			else if(pstream) type="application/vnd.apple.mpegurl";
			else type="video/mp4";			
			if(uaJ=="lgw"||uaJ=="lgw2") {
				var options = {};
				options.option = {};
				options.option.subtitle={"show":false};
				var mediaOption = escape(JSON.stringify(options));
				//type+=";mediaOption=" + mediaOption;
			}
			console.log("type="+type);
			if(uaJ=="sharp"&&pstream) {			
				type="application/vnd.apple.mpegurl";
				Playerinf("Sharp iptv stream!");
			}
			if(ua.match(/sony/)) type="video/mpeg";
			if(url.indexOf(".mp3")>0&&uaJ!="lg"&&uaJ!="lgw"&&uaJ!="lgw2") type="audio/mpeg";
			if(pmode=="ifrhtml5"){
				video.style.display="none";
				$_("jw").style.display="none";
				$_("other").style.display="block";
				setidprop("other",0);
				var ad2=" style=\\\"position:fixed;top:0px;left:0px;width:100%;height:100%;\\\"";
			
				// sandbox='allow-scripts'
				var st="<iframe style='display:block;background-color:black;position:absolute;top:0px;left:0px;border:none;margin:0px;padding:0px;' width='100%' height='100%' id='piframe' " +
				"src='javascript:d=document;d.clear();d.open();" +
				"d.write(&quot;&lt;html&gt;&lt;head&gt;    &lt;meta name=\\\"viewport\\\" content=\\\"width=100%,height=100%\\\"&gt;    &lt;/head&gt;&lt;body style=\\\"width:100%;height:100%;overflow:hidden;margin:0px;padding:0px;\\\"&gt;" +
				"&lt;video id=\\\"piframevideo\\\""+ad2+" autoplay=true type=\\\""+type+"\\\" src=\\\""+url+"\\\"&gt; &lt;/video&gt;" +
				"&lt;script&gt;" +
				"var video=document.getElementById(\\\"piframevideo\\\");" +
				"var fst=0;"+
				"video.addEventListener(\\\"timeupdate\\\",function(){" +
				"var hash=window.location.hash.split(\\\"-\\\");" +
				"if(hash[0]==\\\"rewind\\\"){video.currentTime=hash[1];}"+
				"window.location.hash=\\\"\\\";" +
				"window.top.getVideoPlayInfo(video.currentTime,video.duration);" +
				"});" +
				"function buffering(){window.top.buffering(video.buffered.end(0)/video.duration);}" +
				"video.addEventListener(\\\"error\\\", function(event){window.top.html5error(event);});" +
				"video.addEventListener(\\\"progress\\\", function(){buffering();});" +
				"video.onmousemove=function(event){window.top.showPlayer();window.top.triggerHide();};	" +
				"document.addEventListener(\\\"keydown\\\",window.top.keyHandlerPress,false);" +
				"&lt;/script&gt;" +
				"&lt;/body&gt;&lt;/html&gt;&quot;);d.close();'>";
				//st="<iframe src='http://85.17.30.89/ifrhtml.php?type="+type+"&video="+encodeURIComponent(url)+"' style='display:block;background-color:black;position:absolute;border:none;margin:0px;padding:0px;' width='1280px' height='100%' id='piframe'></ifame>"
				console.log(st);
				$_inner("other",st);
				setTimeout(function(){
					video=$_("piframe").contentWindow.piframevideo;
					console.log("video=");
					console.log(video);
					if(video==null) {
						videoLoad("off",-1);
						video=$_("video");
					}
					},300);
			}
			else {
				video=$_("video");				
				if(start==null){
					video.addEventListener('loadedmetadata', function() {
						clearTimeout(errauto);
						if((platform=="tizen"||uaJ=="pa"||uaJ=="sony"||uaJ=="sharp"||platform=="android-device")&&Main.GL['xmode']>0) {
							setVideoResolution();		
							 video.play();
						}
						else video.play();
						Playerinf("");
					}, false);
				}
				else video.addEventListener('loadedmetadata', function() {
						clearTimeout(errauto);
					if((platform=="tizen"||uaJ=="pa"||uaJ=="sony"||uaJ=="sharp"||platform=="android-device")&&Main.GL['xmode']>0) {
						setVideoResolution();						
						video.play();
					}
					else video.play();
					Playerinf("");this.currentTime=start;
					}, false);
				
				video.src=url;
				video.style.display="block";
				$_("jw").style.display="none";
				try{video.load();}catch(e){console.log(e);}
				video.type=type;	

				video.autoplay=true;
				if(platform=="android-device"){
					video.addEventListener("click", function () {
					    video.play();
					    setVideoResolution();
					    console.log("play");
					});
				}
				else{
					video.play();	
				}
			}
			//video.track=video.src+".src";
			
		}
		if(Main.timeStart>0) {
			video.style.display="none";
			$_("jw").style.display="none";
		}
		fst=true;
		if(uaJ=="pa"&&false) {
			if(pmode=="html5"||pmode=="ifrhtml5") launchFullScreen(video);
			else launchFullScreen(media);
		}
		setWhitestripes();
		if(gV(playElement["event"],"onstartvideo")!="") {
			var myImage = new Image(1, 1);
			myImage.src = addident(playElement["event"]["onstartvideo"]);
		}
		
		}
		catch(e){console.log(e); Main.inf("_FPOshibka_ URL");}
	}
	}
	catch(e){
		console.log(e);
		Main.popUp("Play "+url.substr(0,15)+"...<br>"+e.message,5000);
	}
}

function setidprop(id,n){
	if(n==0){
		$_(id).style.top="0px";
		$_(id).style.left="0px";		
		getwh();
		
		$_("subtitle").style.width="90%";
		$_("subtitle").style.top="80%";
		$_("subtitle").style.fontSize=css_wh(40)+"px";
		$_("subtitle").style.left="5%";
		$_(id).style.width=innerW+"px";
		$_(id).style.height=innerH+"px";
		
	}
	else if(n==1){
		$_(id).style.top="0px";
		$_(id).style.left="0px";
		$_(id).style.width="1000px";
		$_(id).style.height="100%";
	}
	else{
		$_(id).style.top="63%";
		$_(id).style.left="67%";
		$_(id).style.width="32%";
		$_(id).style.height="37%";
	}
}
Player.get3DMode = function () {	
    try {
        if (this.Screen3Dplugin != null) {
            if (1 == this.Screen3Dplugin.Flag3DEffectSupport() || this.Screen3Dplugin.Flag3DTVConnect() == 1) {
                return this.mode3D;
            } else {
                return 0;
            };
        };
    } catch (e) {
        return 0;
    };
};
Player.change3DMode = function (x_mode) {
    if (this.Screen3Dplugin != null) {
        this.mode3D = x_mode;
        this.status3D = '';
        if (1 == this.Screen3Dplugin.Flag3DEffectSupport() || this.Screen3Dplugin.Flag3DTVConnect() == 1) {
            switch (x_mode) {
            case 0:
                this.status3D = '3D OFF';
                break;;
            case 1:
                this.status3D = 'SIDE-BY-SIDE';
                break;;
            case 2:
                this.status3D = 'TOP-BOTTOM';
                break;;
            };
            if (Main.seriesC) {
                if (this.Screen3Dplugin.Check3DEffectMode(x_mode) == 1) {
                    this.Screen3Dplugin.Set3DEffectMode(x_mode);
                };
            } else {
                Player.play(Player.url, 0);
            };
        };
        Playerinf(this.status3D);
    }
    else Playerinf("3D _FPnePodderzhivaetsya_!");
    
};
var abf=[0.05,0.1,0.2,0.3,0.5,0.7,1,1.2,1.8,2.5,3,4,5,6,7,8,9,10,13,15,20];

Player.SetBuffer = function (buf) {
	Main.GL['timeout']=30;
	if(buf==null) buf=parseInt(Main.GL["buffer"]);
	if(buf>20) buf=20;
	else if(buf<1) buf=1;
	if(buf<=17) var all_buf=10;
	else all_buf=20;
    var x_buf = parseInt((all_buf * 1048576), 10);
    var x_ibuf = parseInt((abf[buf] * 1048576), 10);
    if(rek_url!=""){
    	//x_buf=10485760;
    	//x_ibuf=2864320;
    }
    if(buf==2) return;
    if (Player.Sef) {
    	Player.SefPlugin.Execute('SetInitialBuffer', x_ibuf);
    	if(buf>3) {
    		Player.SefPlugin.Execute('SetTotalBufferSize', x_buf);
    		Player.SefPlugin.Execute('SetPendingBuffer', x_ibuf);
    	}
    } else {
    	Player.plugin.SetInitialBuffer(x_ibuf);
    	if(buf>3) {
    		Player.plugin.SetTotalBufferSize(x_buf);
    		Player.plugin.SetPendingBuffer(x_ibuf);
    	}
    }
    console.log("buf="+x_buf+"/"+x_ibuf);    
};
Player.GetResolution = function () {
        if (playUrl.indexOf('.mp3') < 0 && this.w == 0) {
            try {
                if (this.Sef) {
                    var return_result = this.SefPlugin.Execute('GetVideoResolution');
                    return_result = return_result.split('|');
                    if (return_result.length > 0) {
                        this.w = return_result[0];
                        this.h = return_result[1];
                    };
                } else {
                    this.h = this.plugin.GetVideoHeight();
                    this.w = this.plugin.GetVideoWidth();
                };
				
            } catch (e) {
                this.w = 0;
                this.h = 0;
            };
        };
        if (this.w == 5) {
            this.h = 432;
            this.w = 540;
        } else {
            if (this.w == 4) {
                this.h = 270;
                this.w = 480;
            } else {
                if (this.w == 3) {
                    this.h = 288;
                    this.w = 384;
                } else {
                    if (this.w < 128 || this.w == '') {
                        this.h = 0;
                        this.w = 0;
                    };
                };
            };
        };
        var res = this.w + 'X' + this.h;
        if(this.w>0) $_inner("infR",Player.w+"x"+Player.h);
       console.log(res);
        if (playUrl.indexOf('.mp3') > 0) {
            res = '- MP3 -';
        }
        if(Main.GL['xmode']==1) Playerinf("FULL");
        else if(Main.GL['xmode']==0) Playerinf("ORIGINAL");
        else if(Main.GL['xmode']==2) Playerinf("MANUAL "+Main.GL['Pw']+"%/"+Main.GL['Ph']+"%");
};
Player.OnBufferingStart = function () {
	if($_("playerBottom").style.display=="none"&&$_("loading").style.display=="none") Playerinf("_FPZagruzka_. 1%");
	else $_inner("infR","_FPZagruzka_. 1%");        
 
	
   
};
Player.OnBufferingProgress = function (per) {
	videoLoad("on",Player.cur_time);
	if($_("playerBottom").style.display=="none") Playerinf("_FPZagruzka_. "+per+"%");
	else $_inner("infR","_FPZagruzka_. "+per+"% ");        
 	
	clearTimeout(Player.start_timeout);   
};
var last_w=0,last_h=0;
Player.OnBufferingComplete = function () {
	clearTimeout(Player.start_timeout);
    clearTimeout(buffering_timer);
    setTimeout('videoLoad("off", Math.random());',500);
	glSec=0; 
    this.jump=false;
    try {
    	Player.total_time = parseInt((Player.Sef) ? Player.SefPlugin.Execute('GetDuration') : Player.plugin.GetDuration());
    } catch (e) {
    	
    };
    if(Player.total_time<1) setTimeout("Player.total_time = parseInt((Player.Sef) ? Player.SefPlugin.Execute('GetDuration') : Player.plugin.GetDuration());",1200);
  
    Player.total_time=Math.ceil(this.total_time/1000);
    console.log("total time="+this.total_time);
    Player.GetResolution();
    getVideoPlayInfo();
    if (playUrl.indexOf('.mp3') < 0) setTimeout("Player.setSize("+Main.GL['xmode']+");", 100);   
    Player.GetAudioNum();  
    $_inner("infR",Player.w+"x"+Player.h);
     
};
var sefUrl="";
Player.SEFPlay = function (x_url, x_sec,mode) {
	//x_url=x_url.replace(/ /g,"%20");
	sefUrl=x_url;
	//x_url="http://obovse.ru/ua.php|COMPONENT=HAS";
	//Main.popUp(x_url);
	if(mode) Player.SefPlugin.Close();
	Player.SefPlugin.Open('Player', '1.000', 'Player');
    console.log("x_url="+x_url);
    Player.SefPlugin.Execute('InitPlayer', x_url);
    Player.SefPlugin.OnEvent = 'Player.SefOnEvent';
    if (Player.get3DMode() != 0) {
        if (Main.buffer > 10) {
            Main.buffer = 10;
        };
        console.log("3d prop");
        Player.SefPlugin.Execute('SetPlayerProperty', '2', '3', Player.get3DMode());
    } else {
        if (x_url.indexOf('.mp3') > 0) {
            if (Main.buffer > 0.5) {
                Main.buffer = 0.5;
            };
            Player.SefPlugin.Execute('SetPlayerProperty', '5', '0', '0');
        };
    };
   // Player.SefPlugin.Execute('SetPlayerProperty', 7, 0, 0);
  //  Player.SefPlugin.Execute('SetPlayerProperty', '9', 'Your user-agent', '0');
    if(Main.GL["timeoutiptv"]>49) Player.SefPlugin.Execute('SetInitialTimeOut', Main.GL["timeoutiptv"]);
    //Player.SefPlugin.Execute('SetPlayerProperty', '3', "User-Agent:", "Mozilla/5.0");
    Player.SefPlugin.Execute('StartPlayback', x_sec);
};
function setProp(n){
	if(plmini_on) return;
	if(n<0) n=2;
	else if(n>2) n=0;
	if(n==0){
		 var text = 'ORIGINAL';
		 webapis.avplay.setDisplayMethod("PLAYER_DISPLAY_MODE_LETTER_BOX");
		//webapis.avplay.setDisplayRect(0, 0, 1920, 1080);
	}
	else if(n==1){
		text='FULL';
		webapis.avplay.setDisplayMethod("PLAYER_DISPLAY_MODE_FULL_SCREEN");
		 //webapis.avplay.setDisplayRect(0, 0, 1920, 1080);
	}
	else if(n==2){
		 text = 'AUTO';
		 webapis.avplay.setDisplayMethod("PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO");
		 
	}
	Main.GL['xmode']=n;
	Main.writeFile("settings",JsonSerialize(Main.GL));
	var streaminfo = webapis.avplay.getCurrentStreamInfo();
	for (var i = 0; i < streaminfo.length; i++) {
		if(streaminfo[i].type=="VIDEO") {
			var j=JsonParse(streaminfo[i].extra_info);
			text+=" "+j["Width"]+"x"+j["Height"];
		}
	}
	Playerinf(text);
}
Player.setSize = function (x_mode) {
	//Main.popUp("setSize="+x_mode+"/"+Main.GL["xmode"]+"/"+plmini_on);
		if(plmini_on) return;
    	var x_res=960,y_res=540;
        if (this.w == 0 || this.w == '') Player.GetResolution();
        var area_x, area_y, area_w, area_h, crop_x, crop_y, crop_w, crop_h, text;
        area_x = 0;
        area_y = 0;
        area_w = 960;
        area_h = 540;
        crop_x = 0;
        crop_y = 0;
        crop_w = this.w;
        crop_h = this.h;		
        if(playElement["chat"]!=""){
        	 if (this.Sef) {
                 this.SefPlugin.Execute('SetDisplayArea', 0, 0, 750, 540);
             } else {
                 this.plugin.SetDisplayArea(0, 0, 750, 540);
             };
             Playerinf("CHAT");
             return;
		}
        if (this.w == 0 || this.w == '') return;
        switch (x_mode) {
        case 0:
            if (crop_w / crop_h < 1.79 || this.w == 0) {
                text = 'ORIGINAL';
                area_w = y_res * crop_w / crop_h;
                area_x = (x_res - area_w) / 2;
            } else {
                text = 'ORIGINAL';
                area_h = x_res * crop_h / crop_w;
                area_y = (y_res - area_h) / 2;
            };
         break;
         case 1:
            text = 'FULL';
         break;  
         case 2:        	 
            text = 'MANUAL'; 
            if(this.change){
            	text+=" "+Main.GL['Pw']+"%/"+Main.GL['Ph']+"%"; 
            }
            else Main.SetZoom=false;
            if(Main.GL['Pw']<=100) {
                	area_w = (x_res/100)*Main.GL['Pw'];
                	area_x =(x_res-area_w)/2;
                }
                else {
                    crop_x = crop_w * (Main.GL['Pw'] / 200 - 0.5);
                	crop_w = crop_w * (2 - Main.GL['Pw'] / 100);
                }
                if(Main.GL['Ph']<=100) {
                	area_h = (y_res/100)*Main.GL['Ph'];
                	area_y =(y_res-area_h)/2;
                }
                else{
                    crop_y = crop_h * ((Main.GL['Ph'] / 200) - 0.5);
                	crop_h = crop_h * (2 - Main.GL['Ph'] / 100);
                }
                if((Main.GL['Pw']>100||Main.GL['Ph']>100) && (Main.serieF || Main.serieH)) text+="";

        break;
        default:
        	Player.setSize(0);
        	return;
            text = 'Не определён!';
            break;
        };
        if (this.Sef) {
            this.SefPlugin.Execute('SetDisplayArea', area_x, area_y, area_w, area_h);
            if(x_mode!=1) this.SefPlugin.Execute('SetCropArea', crop_x, crop_y, crop_w, crop_h);
            else if(this.change) this.SefPlugin.Execute('SetCropArea', 0, 0, 0, 0);
        } else {
            this.plugin.SetDisplayArea(area_x, area_y, area_w, area_h);
             if(x_mode!=1) this.plugin.SetCropArea(crop_x, crop_y, crop_w, crop_h);
             else if(this.change) this.plugin.SetCropArea(0, 0, 0, 0);
        };
        Playerinf(text);
        this.change=true;   
};
Player.OnCurrentPlayTime = function (_0xf8efx1e) {
	Player.oncur++;
	if($_("loading").style.display=="block") {				
		videoLoad("off",Math.random());
	}
        this.cur_time = parseInt(_0xf8efx1e, 10);
        this.cur_time = Math.ceil(this.cur_time/1000);
        //Player.GetResolution();
        if(last_w!=this.w||last_h!=this.h){
        	// setTimeout("Player.setSize("+Main.GL['xmode']+");", 100);   
        	// Player.GetAudioNum();  
     }
        getVideoPlayInfo();   
};
var iptv_succed=false;
Player.SefOnEvent = function (num, _0xf8efx2e){
    switch (num) {
    case 1:
    case 3:
    case 4:
    case 6:    	
    	if(is_rek&&rek_url!="") {
    		console.log(event);
    		err_rek("errloadfilesams"+num);
    		return;
    	}
    	if(handler=="menu"||rek_url!=""||terminated) return;
    	if(Player.cur_time==0) gP().sendStat(0);
    	if(Main.GL["timeoutiptv"]>55) return;
    	if((!pstream||is_vod(playUrl))&&Player.cur_time>0) {
    		if(num==4){
    			setTimeout("samsStop();	loadDataSrc('"+sefUrl+"',true,"+Player.cur_time+");",2500);
    			Playerinf("_FPSoedineniePrervano_!"+Player.cur_time+sefUrl);
    		}
    		return;
    		}
		iptv_retry++;
		if(pstream&&!is_vod(playUrl)&&iptv_succed){
			samsStop();		
			setTimeout("loadDataSrc(playUrl,true);",500);
			Playerinf("_FPOshibka_! _FPPodkluchenie_ "+iptv_retry+"...");
			return;
		}
		if(iptv_retry>3) {
			stopMedia();
		}
		else{
			if(!plmini_on) {
				if(num==1) var t=" _FPsoedineniya_";
				else if(num==3) t=" 404";
				else if(num==4) t=" _FPpodklucheniya_";
				else t="";
				lifeN=0;
				lifeSec=-1;
				videoLoad("on");
				samsStop();
				//Main.popUp(playUrl);
				playUrl=streamnum(playElement["url"],1);
				loadDataSrc(playUrl,true);
				Playerinf("_FPOshibka_"+t+"! _FPPodkluchenie_  "+(iptv_retry+1)+"...");
			}
		}
	break;
    case 11:
        Player.OnBufferingStart();
        iptv_succed=true;
        break;
    case 12:
        iptv_succed=true;
        iptv_retry=0;
        Player.OnBufferingComplete();
        subRecount();
        break;
    case 13:
        iptv_succed=true;
        Player.OnBufferingProgress(_0xf8efx2e);
        break;
    case 14:
    	if($_("loading").style.display=="block") {
			videoLoad("off", Math.random());
		}
        Player.OnCurrentPlayTime(_0xf8efx2e);
        break;
    };
};
Player.SEFSetNextAudioStream = function (n) {
        if (!this.Sef) {
        	Playerinf('_FPNedostupno_!');
        } else {
        	try{
            if (this.tnum < 2) {
            	Playerinf('_FPDrugZvDorNet_!');
            } else {
                var x_val0 = this.SefPlugin.Execute('GetCurrentStreamID', 1);
                if (x_val0 >= 0) {
                    x_val0+=n;
                    if (x_val0 > (this.tnum - 1)) {
                        x_val0 = 0;
                    }
                    else if (x_val0 < 0) {
                        x_val0 = (this.tnum - 1);
                    }
                    Player.SetAudioStream(x_val0, 1);
                };
            };
        	}
        	catch(e){}
        };
};
Player.LangCodes = {
    6514793: 'Китайская',
    6647399: 'Английская',
    6713957: 'Француская',
    6776178: 'Немецкая',
    6911073: 'Итальянская',
    6975598: 'Японская',
    7040882: 'Корейская',
    7368562: 'Португальская',
    7501171: 'Русская',
    7565409: 'Испанская'
};
Player.SetAudioStream = function (x_val0, x_val1) {
    if (this.tnum > x_val0) {
        Main.a_num = (x_val0 + 1).toString();
        this.SefPlugin.Execute('SetStreamID', 1, x_val0);
        var langCode = this.SefPlugin.Execute('GetStreamLanguageInfo', 1, x_val0);
        var _0xf8efxcf = Player.LangCodes[langCode];
        _0xf8efxcf = (_0xf8efxcf == null) ? 'Неизвестная' : langCode;    
        Playerinf('_FPZvukDorozhka_ №' + (x_val0 + 1).toString());
      
    } else {
        //Player.message += '<tr><td>Не правильный № звукой дорожки!</td></tr>';
    };
};
Player.GetAudioNum = function () {
	this.tnum = 1;
    if (this.Sef) {
        try {
            this.tnum = this.SefPlugin.Execute('GetTotalNumOfStreamID', 1);
        } catch (e) {
            this.tnum = 1;
        };
    };
};
Player.Set3Dtype=function(n){
	if (this.Screen3Dplugin != null){
		try{
			 if (1 == this.Screen3Dplugin.Flag3DEffectSupport() || this.Screen3Dplugin.Flag3DTVConnect() == 1){
				Player.mode3D+=n;
				if(Player.mode3D > 2) Player.mode3D=0;
				else if(Player.mode3D <0) Player.mode3D=2;
				switch (Player.mode3D) {
	            case 0:
	            	Playerinf('3D OFF');
	                break;
	            case 1:
	            	Playerinf('3D SIDE - BY - SIDE');
	                break;
	            case 2:
	            	Playerinf('3D TOP - BOTTOM');
	                break;
	            };
				Player.Screen3Dplugin.Set3DEffectMode(Player.mode3D);
			 }
			 else Playerinf('3D _FPnePodderzhivaetsya_!');
		}catch(e){Playerinf("3D error:"+e);}
	}
	else Playerinf('3D _FPnePodderzhivaetsya_!');
};

var buffering_timer=null; 
function pauseMedia()
{
	clearTimeout(slideTimer);
	if(playUrlAudio!="") sound.pause();
	if(paused) setTimeout("hidePlayer(true);",1000);
	if(is_img(playUrl)||gV(playElement,"type")=="img"){
		
		if(!is_rek) Main.popUp("_FPSlideshow_: _FPOstanovleno_", 1200);	
		paused=true;	
		return;
	}
	
	$_inner("recovery","");
	if(rek_url=="") saveTime = 0;
	if(pmode=="playerjs"){
		uplayer[pmode].pause();
	}
	else if(pmode=="jw"){
		jwplayer("jw").pause();
	}
	else if(pmode=="tizen"){
		 webapis.avplay.pause();
	}
	else if(uaJ=="dune"&&pmode=="media"){
		if (stb.canPause()) {
			stb.pause();
        } else {
        	stb.stop();
        }
	}
	else if(uaJ=="mag"&&pmode=="media"){
		stb.Pause();
	}
	else if(platform=="sams"&&pmode=="media"){
		if (Player.Sef) {
			Player.SefPlugin.Execute('Pause');
	    } else {
	    	Player.plugin.Pause();
	    };
	}
	else{
		if(pmode=="html5"||pmode=="ifrhtml5") {
			video.pause();		
		}
		else if(pmode=="media"||pmode=="ext"){
			media.play(0);
		}
	}
	SaveTime();
	buffering_timer=setTimeout('Main.longpause=true;', 30000);
	paused=true;	
}
function goMedia()
{
	
	console.log("gom"+pmode);
	if(playUrlAudio!="") sound.play();
	if(is_img(playUrl)||gV(playElement,"type")=="img"){
		if(!is_rek) {
			if(!paused){
				if(slide_mode==5000) slide_mode=9000;
				else if(slide_mode==9000) slide_mode=13000;
				else slide_mode=5000;
			}
			startslide();
			Main.popUp("_FPSlideshow_: "+(slide_mode/1000)+"_FPsec_.", 1200);
		}
		paused=false;
		return;
	}	
		
	if(pmode=="playerjs"){
		uplayer[pmode].play();
	}
	else if(pmode=="jw"){
		jwplayer("jw").play();
	}
	else if(pmode=="tizen"){
		 webapis.avplay.play();
	}
	else if(uaJ=="dune"&&pmode=="media"){
        stb.resume();
	}
	else if(uaJ=="mag"&&pmode=="media"){
		stb.Continue();
	}
	else if(platform=="sams"&&pmode=="media"){
		if (Player.Sef) {
	    	Player.SefPlugin.Execute('Resume');
	    } else {
	    	Player.plugin.Resume();
		    };
		if(playUrl.indexOf('http') == 0 && Main.longpause) {
		    setTimeout('rewindMedia(-3);', 100);
		};
	}
	else{
		if(pmode=="html5"||pmode=="ifrhtml5") {
			video.play();
		}
		else if(pmode=="media"||pmode=="ext"){
			media.play(1);
		}
	}
	clearTimeout(buffering_timer);
	Main.longpause=false;
	paused=false;
	subRecount();
	if(platform=="android-device"){
	    setVideoResolution();
	}
}

function samsStop(){
	try{ 
	stopped=true;
	terminated=true;
	$_("loading").style.display="none";
	if(Player.mode3D!=0) Player.Screen3Dplugin.Set3DEffectMode(0);
		Player.mode3D=0;
		Player.total_time = 0;
		Player.cur_time = 0;
		Player.oncur=0;
        if (Player.Sef) {
        	Player.SefPlugin.Execute('Stop');
        	Player.SefPlugin.Execute('ClearScreen');
        	//if(Main.mac!="244b036e2256") {
        		Player.SefPlugin.Close();
        	//}
        } else {
            if (Player.plugin != null) {
            	Player.plugin.Stop();
            	Player.plugin.ClearScreen();
            };
        };
       
	}
	catch(e){}
}
var timeF=0,timerF;
function focuschange(h){
	console.log("Focus: "+h+" / "+timeF);
	if(h.match(/false/i)) {
		timeF=T.inetTime;
	}
	if(h.match(/true/i) && (handler=="player"||handler=="qual")){
		console.log("autook "+(T.inetTime-timeF));
		if(timeF>0 && (T.inetTime-timeF)>40000){
			console.log("pstream "+pstream+" ident "+gV(playElement,"ident")+" is_img "+is_img(playUrl));
			endvideo(1);
		}
		else stopMedia();
		
	}
}
var is_adult=false;
function stopMedia(noforce)
{
	timeF=0;
	sethash();
	if(!plmini_on) SaveTime();
	if(app_cors_once&&!app_cors){
		app_cors_once=false;
		app_cors=app_cors_orig;
		console.log("set app_cors orig");
	}

	if(gV(playElement["event"],"onstopvideo")!=""){
		var myImage = new Image(1, 1);
		myImage.src = addident(playElement["event"]["onstopvideo"].replace("[curTime]",curTime).replace("[totalTime]",totalTime));
	}
	historySave();
	sendr=true;
	stopped=true;
	iptv_succed=false;
	Player.cur_time=0;
	Player.total_time=0;
	curTime=-1;
	totalTime=0;
	PLINDEX=-1;
	subsrc=[];
	Main.inf("",1);	
	if(playUrlAudio!="") {
		if(sound!=null) sound.src="";
	}
	$_("popUp").style.display="none";
	$_("subtitle").style.display="none";
	clearInterval(timerSub);
	flashmode=null;
	console.log("stop "+platform);
	console.log("rek_url "+rek_url);
	clearTimeout(loaderTimer);
	clearTimeout(timerF);
	clearTimeout(slideTimer);
	clearTimeout(endTimer);
	clearTimeout(plmini_timer);
	clearTimeout(eventtimer);
	clearTimeout(timeoutWork);
	clearTimeout(advTimer);
	Main.inf("");
	epg_select=-1;
	clearTimeout(setRekTimer);
	clearTimeout(streamLifeTimer);
	$_inner("chat","");
	$_inner("epg_full","");
	$_("chat").style.display="none";
	$_("epg_full").style.display="none";
	var curPage=gP()||gL();
	if(curPage.XML_URL.indexOf("extensions://")==0){
		$_("ext").style.display="block";
		$_("frame-id").contentWindow.postMessage({'cmd': 'focus','text': ''}, "*");
	}
	
	if(noforce&&handler=="menu") return;
	if(is_img(playUrl)||playUrl=="description"||gV(playElement,"type")=="img"){
		$_inner("jw","");
		$_("jw").style.display="none";
		playUrl="";
		if(vk_audioplayer) if($_("vk_audio").style.zIndex=="-5") {
			$_("vk_audio").style.zIndex="0";
			$_("vk_audio").style.display="block";
		}
	}
	else{

		plmini_on=false;
		is_loadpage(0);
		if(minimize){
			minimizeplayer(false);
		}
		
		if(pmode=="playerjs"){
			$_("jw").style.zIndex="0";
			$_("jw").style.display="none";
			uplayer[pmode].stop();
		}
		else if(pmode=="jw"){
			jwplayer("jw").remove();
		}
		if(platform=="sams"&&pmode=="media"){
			$_("loading").style.display="none";
			samsStop();
		}		
		else if(pmode=="tizen"){
			console.log("tizen stop");
			try
		       {
					webapis.avplay.stop();
		            webapis.avplay.close();
		        }
		        catch (e)
		        {
		        	console.log(e);
		        }
			$_("av-player").style.display="none";
		}
		else{
			if(Math.random()>0.4&&$_("player").style.display=="block"&&rek_url=="") {
				if((platform=="sams"||uaJ=="sony"||uaJ=="pa"||uaJ=="mag")&&Math.random()>0.62) Main.popUp("<img width='35' height='35' src='"+_img("_ST_important.png")+"' style='float:left;padding-right:5px;' /> _FPBlueKnProporcii_");
				else{
				if(curPage.is_iptv>2)  {
					if(Math.random()>0.6) Main.popUp("_FPNpTVprog_?<br> <span style='background-color:red;font-size:10px;'>&nbsp;&nbsp;&nbsp;</span> _FPVmEmVp_");
					else Main.popUp("_FPNpTVprog_?<br>_FPVoVremProsNazh_ <span style='background-color:orange;font-size:10px;'>&nbsp;&nbsp;&nbsp;</span> _FPdVp_. ");
				}
				else if(Math.random()>0.6) Main.popUp("_FPVmVpostBiCe_ "+((pstream)?"IPTV":"_FPVi"+"deo_")+" _FPpleer_а <span style='background-color:red;font-size:10px;'>&nbsp;&nbsp;&nbsp;</span> _FPMenu_ -> HTML5 _FPpleer_ / _FPVstroenniy_</i>");
				else Main.popUp("_FPHotChtVfon_ <span style='background-color:red;font-size:10px;'>&nbsp;&nbsp;&nbsp;</span> _FPvVrPrVid_</i>");
				if(Math.random()>0.3) Main.popUp("<img width='35' height='35' src='"+_img("_ST_important.png")+"' style='float:left;padding-right:5px;' /> _FPKnInfoPerRezh_");
				}
			}
			if(uaJ=="dune"&&pmode=="media"){
				try{stb.stop();}catch(e){}
				$_("dune-api").style.zIndex="0";
			}
			else if(uaJ=="mag"&&pmode=="media"){
				try{stb.Stop();}catch(e){console.log(e);}
			}
			else{
				try{pauseMedia();}catch(e){console.log(e);}	
				if(pmode=="ifrhtml5"){
					$_inner("other","");				
					$_("other").style.display="none";
					$_("jw").style.display="none";
					try{
					video.style.display="none";
					video.src="";
					}catch(e){};
				}
				else if(pmode=="html5"){
					video.style.display="none";
					video.src="";
				}
				else{
					$_("jw").style.display="none";
					$_inner("jw","");
					$_inner("other","");
				}
			}
		}
	}
		videoLoad("off", Math.random());
		handler="menu";
		$_("QualCh").style.display="none";
		$_("player").style.display="none";
		$_("main").style.display="block";
		$_("recovery").style.display="none";
		if(curPage.is_iptv>2) {
			jsc_142427789(null,"notimer");
		}
		FXMLPage.preStyle();	
		$_("bcg1").style.display="none";
		$_("bcg2").style.display="none";
		
		$_("playermini").style.display="none";
		


		linkOver();
		set_times();
		if(platform=="sams") Player.cur_time=0;
		$_("whitestripes1").style.display="none";
		$_("whitestripes2").style.display="none";
}


function selectLang() {
    $_("QualCh").style.display="block";
	var menuCh="";
	Main.qualSelected=0;
	try{
    if (video.audioTracks.length > 1) {
        for (var i = 0; i < video.audioTracks.length ; i++) {
        	menuCh=menuCh+"<div class='menuchannel' id='audioCh"+i+"' style='font-size:21px;'>"+video.audioTracks[i].language+"</div>";
		
        	/*
            if (video.audioTracks[i].language == "en-gb") {
            	video.audioTracks[i].enabled = true;
            }
            else {
            	video.audioTracks[i].enabled = false;
            }*/
        }
    }
    else menuCh=menuCh+"<div class='menuchannel' style='color:gray;font-size:21px;'>_FPOneaudiotrack_</div>";
	}catch(e){menuCh=menuCh+"<div class='menuchannel' style='color:gray;font-size:21px;'>_FPOneaudiotrack_</div>";}	
        $_("QualCh").style.display="block";
        $_inner("QualCh",$_("QualCh").innerHTML+menuCh);
		handler="qual";
		Main.ShowQualPos();	
    //video.play();
}

var advTimer,setRekTimer,streamLifeTimer,lifeSec=-1,lifeN=0;
function streamLife(){
	if(gP().is_iptv>2||(!is_vod(playElement["url"])&&pstream)){
		streamLifeTimer=setTimeout("streamLife();",1200);
		if(stopped||paused||$_("loading").style.display=="block") return;
		if(Main.GL["timeoutiptv"]>55) return;
		//Main.popUp("ct=w"+Player.oncur);
		curTime=getCur();
		if((iptv_succed||curTime>0||(curTime==0&&(uaJ=="lg"||uaJ=="lgw"||uaJ=="lgw2")&&Main.series!="LW"))) {
			if(curTime!=lifeSec) {
				lifeN=0;
				lifeSec=curTime;
			}
			else {
				lifeN++;
				if(ttmac) Main.popUp("lifeN"+lifeN,1000);
				if(lifeN>12&&lifeN>Main.GL["timeoutiptv"]*1.2){
					lifeN=0;
					lifeSec=-1;
					iptv_retry++;
					easystop(1);
					if(iptv_retry>2) gP().sendStat(0);
					loadDataSrc(playUrl,true);
					Playerinf("_FPPodkluchenie_ "+iptv_retry+"...");
				}
			}
		}
	}
}
var rekLifeTimer;
function rekLife(){
	if(!is_rek) return;
	if(is_img(playUrl)||gV(playElement,"type")=="img") return; 
	rekLifeTimer=setTimeout("rekLife();",1000);
	if(paused||rek_url=="") return;
	console.log("rekLife "+getCur()+"/"+lifeN+"/"+paused);
	curTime=getCur();
	if(curTime!=lifeSec) {
		lifeN=0;
		lifeSec=curTime;
	}
	else {
		lifeN++;
		if(lifeN>10){
			if(ttmac) Main.popUp("REK END LifeN "+lifeN);
			lifeN=0;
			lifeSec=-1;
			if(curTime<1) err_rek("errreklifeend0");
			else err_rek("errreklifeend");
		}
	}
	
}



function arrurl(u){
	console.log("ARR "+Main.GL['quality']+" / "+u);
	var url="";
	try{
		var z=JsonParse(u);
		if(z!=null){
			var n=0,nmin=10;
			for(var i=0;i<z.length;i++){
				if(z[i][2]<nmin&&Main.GL['quality']<=z[i][2]){
					console.log("NURL n="+i);
					n=i; nmin=z[i][2];
				}
			}
			
			url=z[n][1];
			console.log("ARRURL n="+n);
			console.log(z[n]);
			
			if(url==null||url=="null"||url==""){
				stopMedia();
				is_loadpage(-1);
				return;
			}
			Main.QualityURL=z;
			console.log(Main.QualityURL);
			subsrc=[];
			if(z[n][3]!=null) if(z[n][3][0][0]!=null) subsrc=z[n][3];
		}
	}
	catch(e){}
	return url;
}
function streamnum(url,m){
	if(typeof url=="object"){
		if(url.length>0){
			if(gV(playElement,"stream_num")=="") playElement["stream_num"]=0;
			if(m) playElement["stream_num"]++;
			if(typeof url[playElement["stream_num"]]=="undefined") playElement["stream_num"]=0;
			url=url[playElement["stream_num"]];
			console.log("numurl "+playElement["stream_num"]+" "+url);
		}
	}
	return url;
}
var pstr="",playElement={},is_arc=false;
function playVast(url){
	if(url){
		rek_url=url;
		pstream=(rek_url.indexOf(".m3u8")>0)?1:0;
		
		pmode=(pstream)?Main.GL['streamplayer']:Main.GL['player'];
			
		if(platform=="android-device") pmode="html5";
		if(platform=="sams") pmode="media";
		
		console.log("rek type "+pmode);		
		if(ttmac) {
			setTimeout('Main.popUp("REK: '+rek_url+'", 2000);',6500);
		}
		handler="player";
		playElement={};
		renderPlayer(rek_url);
		setTimeout("loadDataSrc(rek_url);",70);
		return;
	}
}
function playMedia(pe)
{
	if(pmode=="jw"&&!window.jwplayer){
		Main.popUp("JWPlayer not loaded or not supported on your device! Change type player in Settings or restart app");
		handler="menu";
		return;
	}	

	playElement=pe;	
	rek_url="";

	oInset[insetActive].stopLoad();
	url=playElement["url"];
	playElement["ident"]=getIdent();
	console.log(playElement["ident"]+": "+url);
	url=streamnum(url);

	try{
		if(url==null||url==undefined) {
			Main.popUp("_FPPustayaSsilka_");
			stopMedia();
			return;
	}
	$_inner("epg_full","");
	if(url.indexOf("[")==0) url=arrurl(url);
	else if(url.indexOf("{")==0) {
		playElement["json_url"]=JsonParse(url);
		if(playElement["json_url"]==null){
			Main.inf("Error JSON decode stream url. Must be {\"720\":{\"url\":\"\",\"title\":\"\"}}",1800);
		}
		else autoQualStartPlay(playElement);
		return;
	}
	else if(url.indexOf("NotFound")==0){
		return;
	}
	if(url.indexOf("[")==0) url=arrurl(url);
	
	if(is_m3u8(url)) pstream=true;
	else pstream=false;
	statusbar(url, "link");
	console.log("pstream "+pstream+" openwith "+gV(playElement,"openwith")+" url="+url);
	console.log("pmode = "+pmode);
	if(gV(playElement,"openwith")=="") {
		if(url.indexOf("#playerjs")>0) {
			url=url.replace("#playerjs","");
			pmode="playerjs";
		}
		else if(platform=="tizen"){
			pmode=(pstream)?Main.GL['streamplayer']:Main.GL['player'];
		}
		else{
			if(url.indexOf("#media")>0){
				pmode="media";
				url=url.replace("#media","");
			}
			else pmode=(pstream)?Main.GL['streamplayer']:Main.GL['player'];			
		}
	}
	else pmode=gV(playElement,"openwith");

	
	var orig_url=url;

	console.log("url="+url);			

	
	
	
	setPosition(0);
	if(platform=="android-device"&&rek_url!="") pmode="html5";	

	optLangSel=0;

	if(is_img(url)||gV(playElement,"type")=="img") hidePlayer();
	else resetProgress();

	if(typeof playElement["subtitles"]=="object"){
		console.log("sub="+playElement["subtitles"]);
		subsrc=playElement["subtitles"];
	}
	else if(gV(playElement,"subtitles")!=""){
		playElement["subtitles"]=JsonParse(playElement["subtitles"]);		
		//console.log(playElement["subtitles"]);
		if(typeof playElement["subtitles"]=="object") subsrc=playElement["subtitles"];
	}
	console.log("SUBSRC");
	console.log(typeof playElement["subtitles"]);
	console.log(playElement);
	console.log(subsrc);
	
	info_mode=0;
	iptv_retry=0;
	startM=0;
	Player.oncur=0;
	console.log("curPage.XML_URL="+curPage.XML_URL+" is_vod="+is_vod(url)+" pstream="+pstream);
	
	if(gP().is_iptv>2||(!is_vod(url)&&pstream)) {
		clearTimeout(streamLifeTimer);	
		lifeN=0;
		lifeSec=-1;
		streamLifeTimer=setTimeout("streamLife();",2000);
		epg_channels=curPage.channels;
		epg_select=select;
		$_("progressBall").style.display="none";		
		getshowEpg();
	}
	else{
		epg_channels=[];
		epg_select=-5;
		$_("progressBall").style.display="block";
	}
	if(gV(playElement,"catchup")!=""||gV(playElement,"catchup_days")!=""){
		is_arc=1;
		$_("progressBall").style.display="block";
		if(gV(playElement,"catchup")=="") playElement["catchup"]="default";
		if(gV(playElement,"catchup_days")=="") playElement["catchup_days"]=3;
		if(gV(playElement,"arcCurTime")!="") {
			arc_timestamp=parseInt(playElement["arcCurTime"]);
			arc_fwd=arc_timestamp-T.timestamp;
		}
	}
	else is_arc=0;
	
	lastView2=lastView;
	lastView=select;	
	lastViewTitle2=lastViewTitle;
	lastViewTitle=playElement["title"];
	lastViewUrlOrig=url;

	renderPlayer(url);
	
	//$_('progressBall').className='progressBall';

	console.log("PlMedia="+url);
	if(plmini_on) loadDataSrc(url);
	else {
		playUrl=url;
		setTimeout("loadDataSrc(playUrl);",70);
	}
	
	triggerHide();
	videoLoad("on");
	getSaveTime();
	}
	catch(e){
		console.log(e);
		Main.popUp("Err Play media:<br>"+e.message);
		loadDataSrc(url);
	}
	if(subsrc.length>0) Playerinf(" ");
}
/*
Function forwardMedia()
@param- none
@Description- forwards the running video by 10sec.
Returns- none
*/
var lastSec=0,loaderTimer=null;
function videoLoad(mode,sec)
{
	console.log("videoLoad "+mode);
	if(pmode=="jw") {
		$_("loading").style.display="none";
		return;
	}
	if(ttmac) {
		Main.popUp("videoLoad "+mode+"<br>"+sec, 400);
		pop2msg=[];
	}
	clearTimeout(loaderTimer);
	if(plmini_on){
		$_("loading").style.left=css_w(1020)+"px";
		$_("loading").style.top=css_wh(innerH-185)+"px";		
	}
	else {
		
		$_("loading").style.left=css_w(580)+"px";
		$_("loading").style.top=css_wh(250)+"px";
	}
	if(mode=="on") {
		if(handler=="menu"&&!plmini_on) return;
		$_("loading").style.display="block";
		if(sec!=null) {
			lastSec=sec;
		}
		if(pmode=="media"&&uaJ=="lg"&&Main.series!="LW") {
			loaderTimer=setTimeout('$_("loading").style.display="none";',25000);
		}		
		else {
			if(pmode=="tizen"||platform=="sams") loaderTimer=setTimeout('$_("loading").style.display="none";',Main.GL["timeoutiptv"]*1000);
			else if(platform!="sams"&&uaJ!="mag"&&pmode!="tizen"){
				if(pstream||pmode=="media"||pmode=="ext") {
					loaderTimer=setTimeout('$_("loading").style.display="none";',1500);
				}
				else loaderTimer=setTimeout('$_("loading").style.display="none";',10000);
			}
			else loaderTimer=setTimeout('$_("loading").style.display="none";',60000);
		}
	}
	if(mode=="off" && ($_("loading").style.display!="none"||is_img(playUrl)||gV(playElement,"type")=="img")&&lastSec!=sec) {
		forwarded=false;
		$_("loading").style.display="none";
		console.log("TRIG 300 HIDE");
		triggerHide(900,true);
	}
}
function renderPlayer(url){	
	if(plmini_on) return;
	url=url||playUrl||"";
	handler="player";
	$_("main").style.display="none";	
	$_("QualCh").style.display="none";
	$_("player").style.display="block";
	var shortUrl=(url=='assync')?".."+playElement["stream_url"].substr(url.length-23):".."+url.substr(url.length-23);

	$_inner("recovery","");
	if(platform=="android-device"){		
		if(pmode=="html5"||pmode=="ifrhtml5"||pmode=="jw"||pmode=="playerjs"||is_img(url)||gV(playElement,"type")=="img"){
			$_("player").style.backgroundColor="transparent";
		}
		else $_("player").style.backgroundColor="black";
	}
	$_("jw").style.zIndex="0";
	if(pmode=="download") pstr="_FPPereadresaciyaNaFail_...";
	else if(gV(sIconPlayer,pmode)!="")  pstr="<img id='ico_p' style='padding-top:1px;' width='"+css_w(27)+"' src='"+_img("_ST_"+sIconPlayer[pmode])+"' />";
	else pstr="";
	console.log("is_Rek"+is_rek);
	if(is_rek){	
		$_("prekinfo").style.display="block";
		return;
	}
	else if(playElement["stream_url"]=="description"){
		$_("playerBottom").style.height=css_wh(20)+"px";
		$_("playerBottom").style.top=css_wh(innerH-11)+"px";
	}
	else{
		$_inner("pstr",pstr);
		$_inner("infR","");
		$_inner("infPl","");
		
	}
	$_inner("remainingTime","");
	$_inner("totalTime","");
	
	
	if(Main.GL['next']==1) var vr="_FPPosledovatelno_";
	else if(Main.GL['next']==2) vr="_FPPovtoryat_ _FPodin_";
	else if(Main.GL['next']==4) vr="_FPOtkl._";
	else vr="_FPPovtoryat_ _FPvse_";		 
	if(is_img(playUrl)||gV(playElement,"type")=="img") var timer=40;
	else timer=1200;
	
	tl="<div id='chtitle' style='line-height: 1;'>"+playElement["title"]+"</div>";
	
	if(gP().is_iptv>2) vr="<img width='"+css_w(28)+"' height='"+css_wh(23)+"' src='"+playElement["logo_30x30"]+"'> ";
	var dopnum="";
	if(typeof playElement["playlist"]=="object"){
		if(playElement["playlist"].length){
			dopnum="<br><span style='font-size:80%;'>"+(PLINDEX+1)+"/"+(playElement["playlist"].length)+"</span>";
		}
		
	}
	$_inner("ptt","<div id='info_right' style='float: right;width: 238px;font-size: 75%;overflow:hidden;padding-top:29px;text-align:right;'>"+vr+"<br>"+shortUrl+"<div id='pinfo' style='float:right;color:#CB0048;'></div></div>"+"<div id='info_num' style='float:left;width:5%;font-size:120%;padding-top: 12px;'>"+(parseInt(playElement["index"])+1)+"."+dopnum+"</div>"+  tl);
			

	getshowEpg();
	setTimeout(function(){

	},timer);
}
/*
Function forwardMedia()
@param- none
@Description- forwards the running video by 10sec.
Returns- none
*/
function setLoadPosition(position,per)
{
	gl_buf=0;
	if(is_arc) {
		$_("arrowtime").style.display="block";
		var xt=T.timestamp+arc_fwd+position;
		var tt=gV(playElement,"catchup_days")*24*3600;
		var pos=Math.ceil(((tt+arc_fwd+position)/tt)*innerW);
		setPosition(pos);
		if(pos/innerW>0.95) pos=Math.ceil(0.95*innerW);
		if(pos/innerW<0.02) pos=30;
		$_("arrowtime").style.left=(pos-css_w(80))+"px";  
		$_inner('arrowtime', dt(xt,true,true));
		return;
	}
	curTime=getCur();
	totalTime=getTotal();
	position=curTime+position;
	if (position > 0 && position<totalTime) {
		 var pos=Math.ceil((position/totalTime)*innerW);
		 var xn=Math.ceil(T.inetTime/1000)-7*24*3600;
		 if(arc_fwd==0)
			 setPosition(pos);
		 $_("arrowtime").style.display="block";
		 
		 if(pos/innerW>0.96) pos=Math.ceil(0.96*innerW);
		 if(pos/innerW<0.02) pos=30;
		 $_("arrowtime").style.left=(pos-css_w(30))+"px";  
		 if(per==null) $_inner('arrowtime', getTimeFromMS(position));
		 else $_inner('arrowtime', per+"%");
	}
}
var qch_num="",qch_timer;

function setKey(k){
	console.log("setkey="+k);
	clearTimeout(qch_timer);
	qch_timer=setTimeout(function(){
		qch_num=parseInt(qch_num);
		if(qch_num>gP().channels.length) {
			qch_num=gP().channels.length;
		}		
		gA().focused(qch_num-1);		
		qch_num="";			
	},1300);
	qch_num=qch_num+k;
	Main.popUp("Select to: "+(qch_num<=0?"Inset":qch_num), 1500,"on",true);
}

function setPercent(per){	
	if(is_arc){
		var tt=Math.ceil(T.timestamp-(1-(per/100))*gV(playElement,"catchup_days")*24*3600);
		console.log(tt);	
		arc_fwd=0;
		arc_timestamp=0;
		arcfwd(Math.ceil(tt-T.timestamp));	
		return;
	}
	else if(gP("is_iptv")>2) {
		clearTimeout(qch_timer);
		qch_timer=setTimeout(function(){
			qch_num=parseInt(qch_num);
			if(qch_num>gP().channels.length) {
				Main.popUp("Не существует!", 1300);
			}
			else {
				setSelect(qch_num-1);
				gA().play();
			}
			qch_num="";			
		},1300);
		qch_num=qch_num+per/10;
		Main.popUp("Open channel: "+qch_num, 1500,"on",true);
		return;
	}
	else sec=Math.ceil(((per/100)*getTotal())-getCur());
	setLoadPosition(sec,per);
	if(sec<0) rewindMedia(sec,true);
	else forwardMedia(sec,true);	
}

function arcurl(u,t,catchup,catchup_source){
	var au=u;
	if(catchup=="default"&&catchup_source!=""){
		au=catchup_source.replace("${start}",t).replace("${timestamp}",T.timestamp).replace("${offset}",T.timestamp-t);
	}
	else if(catchup=="append"&&catchup_source!=""){
		au+=catchup_source.replace("${start}",t).replace("${timestamp}",T.timestamp).replace("${offset}",T.timestamp-t);
	}
	else if(catchup=="flussonic"||catchup=="fs"||catchup=="flussonic-hls") {
		au=au.replace(/([^\?]*\/)([^\?]*?)(\.|\?|$)(.*)/,"$1$2-"+t+"-10800$3$4");
	}
	else if(catchup=="shift"||1) {
		if(u.indexOf("?")>0) au+="&";
		else au+="?";
		au+="utc="+t+"&lutc="+T.timestamp;
	}	
	return au;
}

var forwarded=false,arc_fwd=0,arc_timestamp=0;
function arcfwd(sec){
	console.log(sec);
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
	arc_fwd+=sec;
	videoLoad("on");//+parseInt(gV(playElement,"start")
	arc_timestamp=T.timestamp+arc_fwd;
	if(gV(playElement,"source_url")!="") var u=playElement["source_url"];
	else u=playElement["stream_url"];
	loadDataSrc(arcurl(u,(T.timestamp+arc_fwd),gV(playElement,"catchup"),gV(playElement,"catchup_source")));
	getVideoPlayInfo();
}
function forwardMedia(sec,mode)
{
	if(rek_url!=""&&!vk_played) return false;
	if(sec==null) {
		if(glSec==0) sec=10;
		else if(glSec<100) sec=25;
		else sec=60;
	}
	
	if(mode==null){
		glSec+=sec;
		setLoadPosition(glSec);
		clearTimeout(wdtimer);
		wdtimer=setTimeout("forwardMedia("+glSec+",true)",1200);
		return;
	}
	glSec=0;
	sec=Math.ceil(sec);

	$_("arrowtime").style.display="none";
	if(gV(playElement,"catchup")!=""&&gV(playElement,"catchup_days")!=""){
		arcfwd(sec);
	}
	else if(pmode=="playerjs"){
		uplayer[pmode].seek(getCur()+sec);
	}
	else if(uaJ=="dune"&&pmode=="media"){
		stb.setPositionInSeconds(getCur()+sec);
	}
	else if(uaJ=="mag"&&pmode=="media"){
		stb.SetPosTime(stb.GetPosTime()+sec);
	}
	else if(pmode=="tizen"){
		webapis.avplay.jumpForward(sec*1000);
		Player.cur_time=getCur()+sec;
	}
	else if(platform=="sams"&&pmode=="media"){
		console.log("forward sams"+sec);
		videoLoad("on",Player.cur_time);
		 if (Player.Sef) {
			 Player.SefPlugin.Execute('JumpForward', sec);
	     } else {
	    	 Player.plugin.JumpForward(sec);
	     };    
	}
	else if(pmode=="media"||pmode=="ext"){
		console.log("forward media"+sec);
		if(media.playPosition+sec*1000<media.playTime) {
		videoLoad("on",media.playPosition);
		media.seek(media.playPosition+sec*1000);
		}
	}
	else if(pmode=="jw"){
		jwplayer("jw").seek(jwplayer("jw").getPosition()+sec);
	}
	else {
		if(uaJ=="spark"){
			var mt=(Math.ceil(video.currentTime/1000)+sec)*1000;
			if(mt>video.duration){
				var mt=sec+video.currentTime;
			}
			video.currentTime=mt;
		}
		else if(getCur() < getTotal()|| getTotal()<2)
		{
			forwarded=true;
			videoLoad("on",video.currentTime);		
			video.currentTime+=sec;
		}
	}
	if(playUrlAudio!="") sound.currentTime=getCur();
	setTimeout("subRecount();",3000);
	
}
/*
Function rewindMedia()
@param- none
@Description- rewinds the running video by 10sec.
Returns- none
*/
function rewindMedia(sec,mode)
{
	if(rek_url!=""&&!vk_played) return false;
	if(sec==null) {
		if(glSec==0) sec=-10;
		else if(glSec>-100) sec=-25;
		else sec=-60;
	}
	
	if(mode==null){
		glSec+=sec;
		setLoadPosition(glSec);
		clearTimeout(wdtimer);
		wdtimer=setTimeout("rewindMedia("+glSec+",true)",1200);
		return;
	}
	glSec=0;
	sec=Math.ceil(sec);
	$_("arrowtime").style.display="none";
	if(gV(playElement,"catchup")!=""){
		arcfwd(sec);
	}
	else if(pmode=="playerjs"){
		uplayer[pmode].seek(getCur()+sec);
	}
	else if(uaJ=="dune"&&pmode=="media"){
		stb.setPositionInSeconds(getCur()+sec);
	}
	else if(uaJ=="mag"&&pmode=="media"){
		stb.SetPosTime(stb.GetPosTime()+sec);
	}
	else if(pmode=="tizen"){
		webapis.avplay.jumpBackward(-1000*sec);
		Player.cur_time=getCur()+sec;
	}
	else if(platform=="sams"&&pmode=="media"){
		videoLoad("on",Player.cur_time);
	    if (Player.Sef) {        
	        Player.SefPlugin.Execute('JumpBackward', -1*sec);        
	    } else {
	    	Player.plugin.JumpBackward(-1*sec);
	    }; 
	}
	else if(pmode=="jw"){
		jwplayer("jw").seek(jwplayer("jw").getPosition()+sec);
	}
	else {
		if(pmode=="media"||pmode=="ext"){
			videoLoad("on",media.playPosition);
			if(media.playPosition+sec*1000>0) media.seek(media.playPosition+sec*1000);
			else media.seek(0);
		}
		else{
			videoLoad("on",video.currentTime);
			if(getCur() +sec> 0)
			{
				video.currentTime+=sec;
			}
			else video.currentTime=0;
		}
	}
	if(playUrlAudio!="") sound.currentTime=getCur();
	setTimeout("subRecount();",3000);
}


/*
Function optionMedia()
@param- none
@Description- opens window for settings
Returns- none
*/

var saveTime=0,ftimes=null;
function getSaveTime() {
	var ident=gV(playElement,"ident");
	//console.log("getSaveTime "+ident);
	if(ident==""||rek_url!=""||is_rek) return;
	try{
		if(ftimes==null)  return;
		if (typeof ftimes[ident]!="undefined") {
			if(ftimes[ident][1]<150&&pstream&&!is_vod()) return;
			saveTime = ftimes[ident][0];
			//console.log("Возобновить на ["+getTimeFromMS(saveTime)+"]");
			$_("recovery").style.display=$_("playerBottom").style.display;
			$_("recovery").style.zIndex="2";
			$_inner("recovery","_FPVozobnovitNa_<br/>["+getTimeFromMS(saveTime)+"]");
			//setTimeout('$_inner("recovery","");saveTime = 0;',60000);
			if(ftimes[ident][2]) ftimes[ident][2]++;
			else ftimes[ident][2]=1;
			Main.writeFile("times",JsonSerialize(ftimes));
		}
		else if(gV(playElement,"start_time")>0){
			saveTime = playElement["start_time"];
			$_("recovery").style.display=$_("playerBottom").style.display;
			$_("recovery").style.zIndex="2";
			$_inner("recovery","_FPVozobnovitNa_<br/>["+getTimeFromMS(saveTime)+"]");
		}
		else if(typeof allTimes[ident]!="undefined"){
			saveTime = allTimes[ident][0];
			//console.log("Возобновить на ["+getTimeFromMS(saveTime)+"]");
			$_("recovery").style.display=$_("playerBottom").style.display;
			$_("recovery").style.zIndex="2";
			$_inner("recovery",allTimes[ident]["d"]+"<br/>["+getTimeFromMS(saveTime)+"]");
		}
		
	}
	catch(e){console.log(e);}
}
 function PlaySaveTime() {
	if(rek_url!="") {
		if(ttmac) Main.popUp("PlaySaveTime false rek="+rek_url, 2500);
		return;
	}
	if(ttmac) Main.popUp("PlaySaveTime "+st, 2500);
	
	if(platform=="sams"||pmode=="tizen"||pmode=="jw"){
		if(getCur()<1) return;		
		var st=saveTime-getCur();
		if(st>0) forwardMedia(st);
		else rewindMedia(st);
	}
	else 
	{
		totalTime=getTotal();	
		console.log(totalTime);
		if(isNaN(totalTime)) return;
		if(totalTime<1) return;
		var sec=saveTime;
		if(uaJ=="dune"&&pmode=="media"){
			stb.setPositionInSeconds(sec);
		}
		else if(uaJ=="mag"&&pmode=="media"){
			stb.SetPosTime(sec);
		}
		else if(pmode=="media"||pmode=="ext"){
			videoLoad("on",media.playPosition);
			media.seek(sec*1000);
		}
		else{
			videoLoad("on",video.currentTime);
			video.currentTime=sec;	
		}
	}
	$_inner("recovery","");
	saveTime = 0;
}
function SaveTime(mode) {
	try{
	if(typeof mode=='undefined') mode="";
	var ident=gV(playElement,"ident");
	console.log("SaveTime id "+ident+" is_rek "+is_rek);
	if(rek_url!=""||is_rek) return;
	
	if(platform=="sams"||platform=="android-device"||platform=="tizen") limit_arr=1500;
	else limit_arr=400;
	console.log("rek_url "+rek_url);
	if(lastViewUrlGo) if(lastViewUrlOrig!=lastViewUrl) {
		console.log("SaveTime no ORIG "+lastViewUrlOrig);
		return;
	}
	if(pstream&&!is_vod()&&(getTotal()<150||getTotal()>11*3600)) {		
		console.log("NO SaveTime is no vod ="+is_vod());
		return;		
	}
	if(ident==""||rek_url!=""||is_img(playUrl)||gV(playElement,"type")=="img") {
		console.log("NO SaveTime is no ident="+ident);
		return;
	}
	if(plmini_on) return;
	if(mode=="andr"){
		curTime=3;
		totalTime=3;
	}
	else{
		curTime=getCur();
		totalTime=getTotal();
	}
	console.log("="+curTime);
    if (curTime> 2&&totalTime>0) {
		if(ftimes==null) ftimes={};
		try {
			var st=0,id=null,len=0;
			for(var i in ftimes){
				if(ftimes[i][2]<st||st==0) {
					id=i;
					st=ftimes[i][2];
				}
				len++;
			}
			if(len>limit_arr) delete ftimes[id];
			if(typeof ftimes[ident] !="undefined") {
				if(curTime>ftimes[ident][0]||totalTime-ftimes[ident][0]<40) ftimes[ident][0]=curTime;
				ftimes[ident][1]=totalTime;
				ftimes[ident][2]=Math.ceil(T.inetTime/10000000);
			}
			else ftimes[ident]=[curTime,totalTime,Math.ceil(T.inetTime/10000000)];
			Main.writeFile("times",JsonSerialize(ftimes));	
		} catch (e) {console.log(e);}
    }
	}
	catch(e){
		Main.popUp("Ошибка сохранения позиции видеофайла: "+e.message, 500);
	}
}

function getIdent(sel){
	if(sel==null) sel=getSelect();
	if(sel>=0) {
		var ch=gP("channels")[sel];
		if(rek_url!=""&&sel==null) return "";
		
		var gi=gV(ch,"ident");
		if(gi!="") {
			if(gi.length==10) return gi;
			else return md5(gi).substr(0,10);
		}
		var title=ch["title"].replace("[HD] ","").replace("[SD] ","");
		var s="";
		try{
			if(ch["stream_url"].indexOf("audio")==0) return "";
			s=oInset[insetActive].get("title",-1)+"-"+title;
			s=s.replace(/_FPGlobPoisk_.*?"/,"");
		//	console.log(s);
			return md5(s).substr(0,10);
		}
		catch(e){}
	}
	return "";
}

function setWhitestripes(){
	if(whitestripes<1){
		$_("whitestripes1").style.display="none";
		$_("whitestripes2").style.display="none";
	}
	else{
		if(whitestripes>100) whitestripes=100;
		$_("whitestripes1").style.display="block";
		$_("whitestripes2").style.display="block";
		$_("whitestripes1").style.height=whitestripes+"px";
		$_("whitestripes2").style.height=whitestripes+"px";
		$_("whitestripes2").style.top=css_wh((720-whitestripes))+"px";		
	}
}

var optScreen=["_FPOriginal_","_FPRastyanut_","_FPRuchnoi_"];
var optScreenJW=["_FPOriginal_","_FPRastyanut_","Fill"];
var optScreenJWE=["uniform","exactfit","fill"];
var optLang=["Нет","ru","rus","ua","en","eng","de","fr","lt","et"],optLangSel=0,optId=[];
var audioTrackHtml5=0;
function newOptions(){
	var menuCh="",id=0;
	try{
		if(typeof playElement["json_url"]=="object"){
			for(var i in playElement["json_url"]){
				if(gV(playElement,"json_select")!=i) menuCh += getOp(id++,i+"p "+gV(playElement["json_url"][i],"type"),true,"enterqual"+i);
			}
			
		}
		
	if(uaJ=="mag") menuCh += getOp(id++,"_FPGromkost_",false,"magvolume");
	if(uaJ=="mag"||uaJ=="dune"){
		menuCh += getOp(id++,"_FPProporcii_ _FPvideo_: "+Main.GL['xmode'],false,"magprop");
	}
	else if(pmode=="playerjs"){
		 menuCh += getOp(id++,"_FPInFullScreen_",true,"full");
		 menuCh += getOp(id++,"_FPGromkost_",false,"playerjsvolume");
	}
	else if(pmode=="jw"){		
		//Main.popUp(text, 111800,"full");
		menuCh += getOp(id++,"JW _FPEkran_: "+optScreenJW[Main.GL["xmode"]],false,"jwstretching");
		
		if(jwplayer("jw").getAudioTracks().length>1){
			var curA=jwplayer("jw").getCurrentAudioTrack();
			if(curA==0) curA="Auto";
			menuCh += getOp(id++,"JW Audio: "+jwplayer("jw").getAudioTracks()[jwplayer("jw").getCurrentAudioTrack()].name+" ("+curA+"/"+jwplayer("jw").getAudioTracks().length+")",false,"jwaudio");
		}	
		
		if(jwplayer("jw").getQualityLevels().length>1){
			var curA=jwplayer("jw").getCurrentQuality();
			if(curA==0) curA="Auto";
			menuCh += getOp(id++,"JW Quality: "+" ("+curA+"/"+(jwplayer("jw").getQualityLevels().length-1)+")",false,"jwquality");
		}
		
		menuCh += getOp(id++,"JW Rate: "+jwplayer("jw").getPlaybackRate()+"x",false,"jwrate");
		
		//if(Player.snum>0) menuCh += getOp(id++,"_FPSubtitles_ MKV: "+Main.s_num+"/"+Player.snum,false,"setsubtitle");
	}
	else if(pmode=="tizen"){
		
		//Main.popUp(text, 111800,"full");
		menuCh += getOp(id++,"_FPEkran_: "+optScreen[Main.GL["xmode"]],false,"tizenekran");
		menuCh += getOp(id++,"_FPZvukDorozhka_ "+Main.a_num+"/"+Player.tnum,false,"setaudio");
		if(Player.snum>0) menuCh += getOp(id++,"_FPSubtitles_ MKV: "+Main.s_num+"/"+Player.snum,false,"setsubtitle");
	}
	else if(platform=="sams"){
		menuCh += getOp(id++,"_FPGromkost_",false,"samsvolume");
		if(Player.tnum>20) Player.tnum=1;
		menuCh += getOp(id++,"_FPZvukDorozhka_ "+Main.a_num+"/"+Player.tnum,false,"samsdor");
		menuCh += getOp(id++,"_FPTip_ 3D",false,"sams3d");
		menuCh += getOp(id++,"_FPBuffer_: "+abf[Main.GL["buffer"]]+" Мб",false,"samsbuf");
		menuCh += getOp(id++,"_FPEkran_: "+optScreen[Main.GL["xmode"]],false,"samsekran");
		if(Main.GL['xmode']==2){
			menuCh += getOp(id++,"_FPShirina_: "+Main.GL['Pw']+"%",false,"samsekranPw");
			menuCh += getOp(id++,"_FPVisota_: "+Main.GL['Ph']+"%",false,"samsekranPh");
		}
		
		//if(Main.QualityURL.length>1) menuCh += getOp(id++,"_FPKachestvo_: "+Main.QualityURL[Main.opSelectedQualIndex][0],false,"videoqual");
				
	
		
	}
	else{
		if(uaJ=="lg"||uaJ=="lgw"||uaJ=="lgw2") menuCh += getOp(id++,"_FPOpciiEkrana_",true,"lgoptions");		
		if(pmode=="html5"||pmode=="ifrhtml5") {
			try{
				if(video.audioTracks!=null) if (video.audioTracks.length > 1) {
					console.log(video.audioTracks);
			    	menuCh += getOp(id++,"_FPZvukDorozhka_ "+video.audioTracks[audioTrackHtml5].language+" "+(audioTrackHtml5+1)+"/"+video.audioTracks.length,false,"audioTracks");
			        for (var i = 0; i < video.audioTracks.length ; i++) {
			        	
					
			        	/*
			            if (video.audioTracks[i].language == "en-gb") {
			            	video.audioTracks[i].enabled = true;
			            }
			            else {
			            	video.audioTracks[i].enabled = false;
			            }*/
			        }
			    }
				}catch(e){}
			if(Main.GL['xmode']==0) menuCh += getOp(id++,"_FPProporcii_ _FPvideo_ Auto",false,"prophtml5");
			else menuCh += getOp(id++,"_FPProporcii_ _FPvideo_ "+Main.GL['xmode'],false,"prophtml5");
			if(Main.GL['xmode']==4){
				Main.GL['Pw']=parseFloat(Main.GL['Pw']);
				Main.GL['Ph']=parseFloat(Main.GL['Ph']);
				if(Main.GL['Pw']<200) Main.GL['Pw']=1280;
				if(Main.GL['Ph']<200) Main.GL['Ph']=720;
				menuCh += getOp(id++,"_FPShirina_: "+Main.GL['Pw']+"",false,"setpw");
				menuCh += getOp(id++,"_FPVisota_: "+Main.GL['Ph']+"",false,"setph");
			}
		}
		//if(Main.QualityURL.length>1) menuCh += getOp(id++,"_FPKachestvo_: "+Main.QualityURL[Main.opSelectedQualIndex][0]);
		if(((uaJ=="lg"||uaJ=="lgw"||uaJ=="lgw2")&&pmode=="media")){
			menuCh += getOp(id++,"_FPPredpDor_: "+optLang[optLangSel],false,"lgzvdor");
		}
		if(pmode=="html5"||pmode=="ifrhtml5") menuCh += getOp(id++,"_FPInFullScreen_",true,"full");		
		
	}
	if(subsrc.length>0){
		if(sub_sel==0) menuCh += getOp(id++,"_FPSubtitles_: _FPOtkl_",false,"subtitle");
		else menuCh += getOp(id++,"_FPSubtitles_: "+subsrc[sub_sel-1][0],false,"subtitle");
	}
	if(whitestripes<1) menuCh += getOp(id++,"_FPAdd stripes_:_FPOtkl._",false,"whitestripes");
	else menuCh += getOp(id++,"_FPAdd stripes_:"+whitestripes+"px",false,"whitestripes");
	
	
	menuCh += getOp(id++,sNext[Main.GL['next']],false,"rezhim");
	menuCh += getOp(id++,"_FPDisplay time_: "+shint(Main.GL["time"]),false,"time");
	menuCh += getOp(id++,"_FPZakrit_",true,"close");
	
	
	$_("QualCh").style.display="block";
	Main.opLength=id;
	$_inner("QualCh",menuCh);
	handler="qual";
	newOptionsPos();	
	}
	catch(e){
		Main.popUp(e.message);
	}
}
function newOptionsPos(){
	if(Main.opSelected<0) Main.opSelected=Main.opLength-1;
	else if(Main.opSelected==Main.opLength) Main.opSelected=0;
	for(var i=0;i<Main.opLength;i++){
		if(i==Main.opSelected) {
			$_("qmenuCh"+i).style.color="#FFFFFF";
		}
		else {
			$_("qmenuCh"+i).style.color="#888888";
		}
	}
}
var timerQual=null,magprop=1;
function magpropv(){
	if(uaJ=="dune"&&pmode=="media"){
		if(Main.GL['xmode']>3) Main.GL['xmode']=1;
		if(Main.GL['xmode']<1) Main.GL['xmode']=3;
		stb.setAspectRatio(Main.GL['xmode']-1);
	}
	else if(uaJ=="mag"&&pmode=="media"){
		if(Main.GL['xmode']>5) Main.GL['xmode']=1;
		if(Main.GL['xmode']<1) Main.GL['xmode']=5;
		if(Main.GL['xmode']==1) stb.SetAspect(0x10);
		else if(Main.GL['xmode']==2) stb.SetAspect(0x20);
		else if(Main.GL['xmode']==3) stb.SetAspect(0x30);
		else if(Main.GL['xmode']==4) stb.SetAspect(0x40);
		else if(Main.GL['xmode']==5) stb.SetAspect(0x50);
	}
	Playerinf("_FPProporcii_: "+Main.GL['xmode']);
}
var curV=1;
function newOptionsChange(x){
	try{
		switch(optId[Main.opSelected]){
			case "audioTracks":
				try{
					audioTrackHtml5+=x;
					if(audioTrackHtml5<0) audioTrackHtml5=video.audioTracks.length-1;
					else if(audioTrackHtml5>video.audioTracks.length-1) audioTrackHtml5=0;
					for (var i = 0; i < video.audioTracks.length ; i++) {
						if(i==audioTrackHtml5) video.audioTracks[i].enabled=true; 
						else video.audioTracks[i].enabled=false; 
					}video.audioTracks[audioTrackHtml5].language+
					$_inner("opText"+Main.opSelected,"_FPZvukDorozhka_ "+video.audioTracks[audioTrackHtml5].language+video.audioTracks[audioTrackHtml5].label+" "+(audioTrackHtml5+1)+"/"+video.audioTracks.length);
				}
				catch(e){Playerinf(e.message);}
			break;
			case "samsvolume":
				if(x==-1) plaginAudio.SetVolumeWithKey(1);
				else if(x==1) plaginAudio.SetVolumeWithKey(0);
			break;
			case "samsdor":
				Player.SEFSetNextAudioStream(x);
				$_inner("opText"+Main.opSelected,"_FPZvukDorozhka_ "+Main.a_num+"/"+Player.tnum);
			break;
			case "sams3d":
				Player.Set3Dtype(x);
			break;
			case "samsbuf":
				Main.GL["buffer"]=parseInt(Main.GL["buffer"])+x;
				if(Main.GL["buffer"]<0) Main.GL["buffer"]=1;
				else if(Main.GL["buffer"]>20) Main.GL["buffer"]=20;
				$_inner("opText"+Main.opSelected,"_FPBuffer_: "+abf[Main.GL["buffer"]]+" _FPMb_");
				Player.SetBuffer(Main.GL["buffer"]);
			break;
			case "samsekran":
				if(typeof Main.GL['xmode']=="undefined") Main.GL['xmode']=0;
			    	Main.GL['xmode']=parseInt(Main.GL['xmode'])+x;
			    	if(Main.GL['xmode']>2) Main.GL['xmode']=0;
			    	else if(Main.GL['xmode']<0) Main.GL['xmode']=2;
			        Player.setSize(Main.GL['xmode']);
			    	newOptions();
			    	Main.writeFile("settings",JsonSerialize(Main.GL));	
			break;
			case "tizenekran":
				if(typeof Main.GL['xmode']=="undefined") Main.GL['xmode']=0;
			    	Main.GL['xmode']=parseInt(Main.GL['xmode'])+x;
			    	if(Main.GL['xmode']>2) Main.GL['xmode']=0;
			    	else if(Main.GL['xmode']<0) Main.GL['xmode']=2;
			    	setProp(Main.GL['xmode']);
			    	newOptions();
			    	Main.writeFile("settings",JsonSerialize(Main.GL));	
			break;
			case "samsekranPw":			
					Main.GL['Pw']=parseInt(Main.GL['Pw'])+x;
					if(Main.GL['Pw']>200) Main.GL['Pw']=200;
					Player.setSize(Main.GL['xmode']);
					$_inner("opText"+Main.opSelected,"_FPShirina_: "+Main.GL['Pw']+"%");
					Main.writeFile("xmodePw",Main.GL['Pw']);
			break;
			case "samsekranPh":
					Main.GL['Ph']=parseInt(Main.GL['Ph'])+x;
					if(Main.GL['Ph']>200) Main.GL['Ph']=200;
					Player.setSize(Main.GL['xmode']);
					$_inner("opText"+Main.opSelected,"_FPVisota_: "+Main.GL['Ph']+"%");
					Main.writeFile("xmodePh",Main.GL['Ph']);
			break;
			case "videoqual":
				clearTimeout(timerQual);
				Main.opSelectedQualIndex+=x;
				if(Main.opSelectedQualIndex>Main.QualityURL.length-1) Main.opSelectedQualIndex=0;
				else if(Main.opSelectedQualIndex<0) Main.opSelectedQualIndex=Main.QualityURL.length-1;
				timerQual=setTimeout(function(){
					videoLoad("on");
					 if (Player.Sef) {
						 Player.SefPlugin.Execute('Stop');
						 Player.SefPlugin.Execute('ClearScreen');
						 Player.SefPlugin.Close();
				        } else {
				            if (Player.plugin != null) {
				            	Player.plugin.Stop();
				            	Player.plugin.ClearScreen();
				            };
				        };
				        Player.w=0;Player.h=0;
					Player.state = Player.STOPPED;
					Player.play(Main.QualityURL[Main.opSelectedQualIndex][1]);			
				},1500);
				$_inner("opText"+Main.opSelected,"_FPKachestvo_: "+Main.QualityURL[Main.opSelectedQualIndex][0]);
			break;
			case "time":
				Main.GL['time']=parseInt(Main.GL['time']);
				if(isNaN(Main.GL['time'])) Main.GL['time']=0;
				Main.GL['time']+=x;			
				if(Main.GL['time']<0) Main.GL['time']=1;
				else if(Main.GL['time']>1) Main.GL['time']=0;
				$_inner("opText"+Main.opSelected,"_FPDisplay time_: "+shint(Main.GL["time"]));
				Main.writeFile("settings",JsonSerialize(Main.GL));
			break;
			case "setpw":
				Main.GL['Pw']=parseInt(Main.GL['Pw']);
				Main.GL["Pw"]+=x;
				$_inner("opText"+Main.opSelected,"_FPShirina_: "+Main.GL['Pw']+"");
				chvr=true;setVideoResolution();
		    	Main.writeFile("settings",JsonSerialize(Main.GL));	
			break;
			case "setph":
				Main.GL['Ph']=parseInt(Main.GL['Ph']);
				Main.GL["Ph"]+=x;
				$_inner("opText"+Main.opSelected,"_FPVisota_: "+Main.GL['Ph']+"");
				chvr=true;setVideoResolution();

		    	Main.writeFile("settings",JsonSerialize(Main.GL));		
			break;
			case "setsubtitle":
				if(pmode=="tizen"){
					Main.s_num+=x;
					if(Main.s_num<0) Main.s_num=Player.snum-0;
					else if(Main.s_num>Player.snum-0) Main.s_num=0;
					if(Main.s_num==0) webapis.avplay.setSilentSubtitle(true);
					else {
						try{
						webapis.avplay.setSilentSubtitle(false);
						webapis.avplay.setSelectTrack("TEXT",(Main.s_num+Player.snum_start-1));
						//webapis.avplay.setSubtitlePosition(getCur()*1000); 
						}
						catch(e){
							Main.popUp("Error: "+e.toString(), 2500);
						}
					}
					$_inner("opText"+Main.opSelected,"_FPSubtitles_ "+Main.s_num+"/"+Player.snum);
				}		
			break;
			case "setaudio":
				if(pmode=="tizen"){
					Main.a_num+=x;
					if(Main.a_num<1) Main.a_num=Player.tnum-0;
					else if(Main.a_num>Player.tnum-0) Main.a_num=1;
					if (Player.tnum < 2) {
			           Playerinf('_FPDrugZvDorNet_!');
			        }
					else {
						try{
						webapis.avplay.setSelectTrack("AUDIO",(Main.a_num+Player.tnum_start-1));
						}
						catch(e){
							Main.popUp("Error: "+e.message, 2500);
						}
					}
					Playerinf("_FPZvukDorozhka_ "+Main.a_num+"/"+Player.tnum);
					$_inner("opText"+Main.opSelected,"_FPZvukDorozhka_ "+Main.a_num+"/"+Player.tnum);
				}
			break;
			case "rezhim":
				Main.GL['next']=parseInt(Main.GL['next']);
				if(isNaN(Main.GL['next'])) Main.GL['next']=0;
				Main.GL['next']+=x;			
				if(Main.GL['next']<1) Main.GL['next']=3;
				else if(Main.GL['next']>3) Main.GL['next']=1;
				$_inner("opText"+Main.opSelected,sNext[Main.GL['next']]);
				Main.writeFile("settings",JsonSerialize(Main.GL));
			break;
			case "subtitle":
				sub_sel+=x;
				if(sub_sel<0) sub_sel=subsrc.length;
				if(sub_sel>subsrc.length) sub_sel=0;
				if(sub_sel==0) $_inner("opText"+Main.opSelected,"_FPSubtitles_: _FPOtkl_");
				else $_inner("opText"+Main.opSelected,"_FPSubtitles_: "+subsrc[sub_sel-1][0]);
				showSubtitles();
				Playerinf(" ");
			break;
			case "magvolume":
				if(uaJ=="mag"){
					xVol+=x*5;
					if(xVol>100) xVol=100;
					if(xVol<0) xVol=0;
					Playerinf("Громкость: "+xVol);
					stb.SetVolume(xVol);
				}
			break;
			case "whitestripes":
				whitestripes+=x;
				if(whitestripes<0) whitestripes=0;
				if(whitestripes<1) $_inner("opText"+Main.opSelected,"_FPAdd stripes_:_FPOtkl._");
				else $_inner("opText"+Main.opSelected,"_FPAdd stripes_:"+whitestripes+"px");
				setWhitestripes();
			break;
			case "magprop":
				Main.GL['xmode']=parseInt(Main.GL['xmode'])+x;			
		    	Main.writeFile("settings",JsonSerialize(Main.GL));	
				magpropv(Main.GL['xmode']);
				$_inner("opText"+Main.opSelected,"_FPProporcii_ _FPvideo_: "+magprop);
			break;
			case "lgzvdor":
				console.log("zv dor change");
				optLangSel+=x;
				if(optLangSel>optLang.length-1) optLangSel=0;
				else if(optLangSel<0) optLangSel=optLang.length-1;
				media.audioLanguage=optLang[optLangSel];
				Main.writeFile("mlang", optLangSel);
				$_inner("opText"+Main.opSelected,"_FPPredpDor_: "+optLang[optLangSel]);
			break;
			case "full":				
				if(pmode=="playerjs"){
					uplayer[pmode].fullscreen();
					$_("playerjs").style.width="100%";
					$_("playerjs").style.height="100%";
				}
				else if(pmode=="html5"||pmode=="ifrhtml5") {
					launchFullScreen(video);
					$_("video").style.width="100%";
					$_("video").style.height="100%";
				}
				else launchFullScreen(media);
				$_("QualCh").style.display="none";
				handler="player";
			break;				
			case "close":				
				$_("QualCh").style.display="none";
				handler="player";		
			break;	
			case "lgoptions":	
				optionMedia();		
			break;				
			case "prophtml5":
				Main.GL['xmode']=parseInt(Main.GL['xmode'])+x;
				if(Main.GL['xmode']>4) Main.GL['xmode']=0;
				else if(Main.GL['xmode']<0)  Main.GL['xmode']=4;
				$_inner("opText"+Main.opSelected,"_FPProporcii_ _FPvideo_ "+Main.GL['xmode']);
				chvr=true;setVideoResolution();
				newOptions();
		    	Main.writeFile("settings",JsonSerialize(Main.GL));					
			break;
			case "playerjsvolume":
				curV+=x*0.1;
				if(curV>1) curV=1;
				else if(curV<0) curV=0;
				if(pmode=="playerjs"){
					uplayer[pmode].volume(curV);
					$_inner("opText"+Main.opSelected,"_FPGromkost_ "+Math.ceil(curV*100)+"%");
				}
			break;	
			case "jwstretching":
				Main.GL['xmode']=parseInt(Main.GL['xmode'])+x;
				if(Main.GL['xmode']>2) Main.GL['xmode']=0;
				else if(Main.GL['xmode']<0)  Main.GL['xmode']=2;
				$_inner("opText"+Main.opSelected,"JW _FPEkran_: "+optScreenJW[Main.GL["xmode"]]);
		    	Main.writeFile("settings",JsonSerialize(Main.GL));
		    	loadDataSrc(playUrl, null, getCur());
			break;				
			case "jwquality":
				var curA=jwplayer("jw").getCurrentQuality();
				curA+=x;
				if(curA>=jwplayer("jw").getQualityLevels().length) curA=0;
				else if(curA<0) curA=jwplayer("jw").getQualityLevels().length-1;
				jwplayer("jw").setCurrentQuality(curA);
				if(curA==0) curA="Auto";
				$_inner("opText"+Main.opSelected,"JW Quality: "+" ("+curA+"/"+(jwplayer("jw").getQualityLevels().length-1)+")");
			break;
			case "jwaudio":
				var curA=jwplayer("jw").getCurrentAudioTrack();
				curA+=x;
				if(curA>=jwplayer("jw").getAudioTracks().length) curA=0;
				else if(curA<0) curA=jwplayer("jw").getAudioTracks().length-1;
				jwplayer("jw").setCurrentAudioTrack(curA);
				if(curA==0) curA="Auto";
				$_inner("opText"+Main.opSelected,"JW Audio: "+jwplayer("jw").getAudioTracks()[jwplayer("jw").getCurrentAudioTrack()].name+" ("+curA+"/"+(jwplayer("jw").getAudioTracks().length)+")");
			
			break;	
			case "jwrate":
				var curA=jwplayer("jw").getPlaybackRate();
				
				curA+=x*0.25;
				if(curA>4) curA=0.25;
				else if(curA<0.25) curA=4;
				jwplayer("jw").setPlaybackRate(curA);
				Playerinf("Rate: "+curA+"x")
				$_inner("opText"+Main.opSelected,"JW Rate: "+curA+"x");
			
			break;				
			default:				
				console.log("out of options switch "+optId[Main.opSelected]);
				if(optId[Main.opSelected].indexOf("enterqual")==0){
					var q=optId[Main.opSelected].split("enterqual")[1];
					if(typeof playElement["json_url"] =="undefined") {Playerinf("_FPOshibka_ _FPparsingaVideossilki_!");return;}
					var url=playElement["json_url"][q]["url"];					
					playElement["json_select"]=q;
					if(gV(playElement["json_url"][q],"audio").indexOf("http")==0) url+="#AUDIO="+playElement["json_url"][q]["audio"];
					Playerinf("Play "+q+"p");
					if(playUrlAudio!=""&&sound!=null) {sound.pause();sound.src="";}
					
					loadDataSrc(streamnum(url), null, getCur());
					$_("QualCh").style.display="none";
					handler="player";	
				}
			break;
		}
	}
	catch(e){
		console.log(e);
	}	
}

function getOp(id,text,click,x){
	console.log(img_dir+"/turn_left.png  FILE");
	optId[id]=x;
	if(fhd) innerH=1080;
	var s= "<div style='width: 100%;height: "+css_wh(43)+"px; overflow:hidden;' onmousemove=\"Main.opSelected="+id+";newOptionsPos();\" id='qmenuCh"+id+"'><div onclick=\"newOptionsChange(-1);\" style='float:left;'><img width='"+css_w(40)+"' src='"+_img("_ST_turn_left.png")+"' ></div><div onclick=\"newOptionsChange(1);\" style='float:right;'><img width='"+css_w(40)+"' src='"+_img("_ST_turn_right.png")+"' ></div><div onclick=\"if("+click+"==true) newOptionsChange(0);\"  id='opText"+id+"' style='font-size:"+css_wh(27)+"px;padding-top:3px;width:auto;overflow:hidden;word-break: break-all;text-align:center;height:"+css_wh(32)+"px;'>"+text+"</div></div>";
	if(fhd) innerH=720;
	return s;
}

function launchFullScreen(element) {
	console.log("launchFullScreen");
	  if(element.requestFullScreen) {
	    element.requestFullScreen();
	  } else if(element.mozRequestFullScreen) {
	    element.mozRequestFullScreen();
	  } else if(element.webkitRequestFullScreen) {
	    element.webkitRequestFullScreen();
	  }
	}

function optionMedia()
{
	console.log("open options");
	if(window.NetCastLaunchQMENU) {
		  window.NetCastLaunchQMENU(); 
	  }
}

/*
Function checkFileExtensions()
@param- url the videotype
@Description- checks for the supported formats
Returns- none
*/
function checkFileExtensions (url) {
	return true;
      for (var i = 0; i < supportedMimeTypes.length; i++) {
            if (url.lastIndexOf(supportedMimeTypes[i]) > 0) {
				currentType=url.slice(url.indexOf(".")+1,url.length);
                return true;
            }
        }
        return false;
};

var infPltimer=null;
function Playerinf(text)
{
	if(text==null) text="";		
	clearTimeout(infPltimer);	
	clearTimeout(inftimer);	
	if(subsrc.length>0){
		if(sub_sel==0) text+=" _FPSubtitles_: _FPOtkl_ ("+subsrc.length+")";
		else text+=" _FPSubtitles_: "+subsrc[sub_sel-1][0];		
	}
	console.log(text);
	$_inner("infPl",text);	
	

	if($_("playerBottom").style.display=="none"&&$_("loading").style.display=="none"){
		inftimer=setTimeout('$_("player_time").style.display="block";$_("pstream").style.display="none";$_inner("infPl","");',1500);	
		$_("player").style.display=="block";
		$_("playerBottom").style.display="none";
		$_("buttonTop").style.display="none";
		$_("recovery").style.display="none";
		$_("ptt").style.display="none";
		$_("pstream").style.display="block";
		$_("player_time").style.display="none";
		try{$_("ico_p").style.display="none";}catch(e){}
		try{$_("info_num").style.display="none";}catch(e){}
		try{$_("infR").style.display="none";}catch(e){}
		try{$_("epg_player").style.display="none";
		$_("epg_player").style.height="85px";}catch(e){}
		triggerHide(4000);
	}
	//showPlayer();
	//triggerHide();
};
var chvr=true;
function setVideoResolution() {
	console.log("setVideoResolution");
	if (Main.GL['xmode']<1||!chvr||(platform=="android-device"&&pmode=="media")) return;
	if(pmode!="html5"&&pmode!="ifrhtml5") {
		//Playerinf("Доступно для HTML5 _FPpleer_!");
		return;
	}
	Playerinf("_FPProporcii_: "+ Main.GL['xmode']);
	var xWidth=0;
    var   videoRatio    = video.videoWidth / video.videoHeight, 
          tagRatio      = 16 / 9;

     if (Main.GL['xmode']==4){
		Main.GL['Pw']=parseFloat(Main.GL['Pw']);
		Main.GL['Ph']=parseFloat(Main.GL['Ph']);
		if(Main.GL['Pw']<200) Main.GL['Pw']=1280;
		if(Main.GL['Ph']<200) Main.GL['Ph']=720;
    	 tagRatio=parseInt(Main.GL["Pw"])/parseInt(Main.GL["Ph"]);
    	 console.log("setVideoResolution"+tagRatio);
    	  video.style.top   = "0px";
          video.style.left  = "0px";
          video.style.width=Main.GL["Pw"]+"px";
          video.style.height=Main.GL["Ph"]+"px";
           if (videoRatio < tagRatio) {
             video.style.WebkitTransform = "scaleX("+ tagRatio / videoRatio +")";
          } else {
             video.style.WebkitTransform = "scaleY("+ videoRatio / tagRatio +")";
          }
          Playerinf("_FPProporcii_: "+ Main.GL['xmode']+" "+Main.GL["Pw"]+"x"+Main.GL["Ph"]);    	
     }
     else if (Main.GL['xmode']<=1) {
       if (videoRatio>=tagRatio-0.01) {
          video.style.width = window.innerWidth + "px";
          video.style.height = window.innerHeight + "px";
          video.style.top   = "0px";
          video.style.left  = "0px";
          video.style.WebkitTransform = "scaleY(1)";
       } else {
          video.style.width = window.innerWidth+16 + "px";
          video.style.height = window.innerHeight+9 + "px";
          video.style.top   = "-6px";
          video.style.left  = "-8px";
          tagRatio      = 4 / 3;
          if (videoRatio < tagRatio) {
             video.style.WebkitTransform = "scaleX("+ tagRatio / videoRatio +")";
          } else {
             video.style.WebkitTransform = "scaleY("+ videoRatio / tagRatio +")";
          }
       }
      
    } else if (Main.GL['xmode']==2){
       if (videoRatio < tagRatio) {
          video.style.WebkitTransform = "scaleX("+ tagRatio / videoRatio +")";
       } else {
          video.style.WebkitTransform = "scaleY("+ videoRatio / tagRatio +")";
       }
       video.style.width = window.innerWidth+16 + "px";
       video.style.height = window.innerHeight+9 + "px";
       video.style.top   = "-6px";
       video.style.left  = "-8px";
    } else {
       tagRatio      = 4 / 3;
       if (videoRatio < tagRatio) {
          video.style.WebkitTransform = "scaleX("+ tagRatio / videoRatio +")";
       } else {
          video.style.WebkitTransform = "scaleY("+ videoRatio / tagRatio +")";
       }
       video.style.width = xWidth ?"2576px":"1728px"; //"2576px";
       video.style.height= xWidth ?"1449px":"976px"; //"1449px";
       video.style.top   = xWidth ?"-186px":"-128px"; //"-186px";
       video.style.left  = xWidth ?"-328px":"-224px"; //"-328px";       


    }
    if (Main.GL['xmode']<=1) {
        video.style.width = window.innerWidth + "px";
        video.style.height = window.innerHeight + "px";
        video.style.top   = "0px";
        video.style.left  = "0px";
     }
    chvr=false;
}

function trim2(str){
	while(str.charAt(str.length-1)==" "){str=str.slice(0,str.length-1);}
	while(str.charAt(0)==" "){str=str.slice(1,str.length);}
	return str;
	}

function show_desc(mode){
	if(mode){
		$_("site").style.display="block";
		$_("top").style.display="block";
		$_("inset").style.display="block";
		$_("top2").style.display="block";
		$_("bottom").style.display="block";
	}
	else{	
		$_("site").style.display="none";
		$_("top").style.display="none";
		$_("inset").style.display="none";
		$_("top2").style.display="none";
		$_("bottom").style.display="none";
	}
}
var subsrc=[],sub_sel=0;
function preparePlay(){
	sub_sel=0;
	audioTrackHtml5=0;
	curV=1;
	$_("prekinfo").style.display="none";
	$_("arrowtime").style.display="none";
	Player.cur_time=-1;
	Player.total_time=-1;
	curTime=-1;
	totalTime=-1;
	if(playUrlAudio!="") $_inner("other","");
	playUrlAudio="";
	is_rek=false;
	clearTimeout(advTimer);
	if(!norek){
		
	}
	norek=false;
	Main.timeStart=0,curTime=0,totalTime=0,si=0;
	Main.opSelected=0;            
	Main.opSelectedQualIndex=0;
	
	lastViewUrlGo=false;
	arc_fwd=0;
	arc_timestamp=0;
	cntIndex=1;
	chvr=true;
}



function videosub_timecode_min(tc) {
	try{tcpair = tc.split(' --> ');
		return videosub_tcsecs(tcpair[0]);
	}
	catch(e){
		return 0;
	}
}

function videosub_timecode_max(tc) {
	try{
		tcpair = tc.split(' --> ');
		return videosub_tcsecs(tcpair[1]);
	}
	catch(e){
		return 1;
	}
}

function videosub_tcsecs(tc) {
	tc1 = tc.split(',');
	tc2 = tc1[0].split(':');
	if(tc2.length==2) tc2.unshift(0);
	secs = Math.floor(tc2[0]*60*60) + Math.floor(tc2[1]*60) + Math.floor(tc2[2]);
	return secs;
}
function splitHls(xmlDoc,proxy){
	var regexp = new RegExp("(https?://.*)","ig");
	var n=0,s="";
	var U=[];
	console.log("splitHls");
	while ((x=regexp.exec(xmlDoc)) != null)
	{
		console.log(x[1]);
		U.push(x[1]);		
	}
	function getU(u){
		var xhr = new XMLHttpRequest();
		xhr.onreadystatechange = function (){
			if (xhr.readyState == 4) {
				if(xhr.status==200){
					s+=xhr.responseText;
					n++;
					if(n<U.length) getU(U[n]);
					else{
						parseVtt(s);
					}
				}
				else{
					if(proxy==null){
						return splitHls(xmlDoc,true);						
					}
				}
				
			}
			
		};	
		xhr.open('GET', u, true);
		xhr.send();		
	}
	getU(U[n]);
}
var el={"subtitles":[]},timerSub,moveSub=1;
function parseVtt(xmlDoc){
	el["subtitles"] = [];
	console.log(el["subtitles"]);
	records = xmlDoc.replace(/\r/g,"").split('\n\n');
	console.log(records);	
	for (var r=0;r<records.length;r++) {
		if(records[r].indexOf("-->")==-1) continue;
		record = records[r].split('\n');
		if(record[0].indexOf("-->")>0){
			record.unshift("");
			el["subtitles"].push(record);
		}
		else{
			el["subtitles"].push(record);
		}
		
	}
	subRecount();
}
function showSubtitles() {
	// detect media element track support in browser via the existence of the addtrack method
	//var myVideo = document.getElementsByTagName('video')[0];
	//var tracksupport = typeof myVideo.addTextTrack == "function" ? true : false;	// check for track element method, if it doesn't exist, the browser generally doesn't support track elements

	// first find all video tags
		// find track tag (this should be extended to allow multiple tracks and trackgroups) and get URL of subtitle file
		var subtitlesrc = '';
		clearInterval(timerSub);
		if(subsrc.length>0&&sub_sel>0){
			$_("subtitle").style.display="block";
			subtitlesrc=subsrc[sub_sel-1][1];
		}
		else{
			$_("subtitle").style.display="none";
			return;
		}
		if(typeof subsrc[sub_sel-1][3]!="undefined") moveSub=subsrc[sub_sel-1][3];
		else  moveSub=1;
		if(subtitlesrc.indexOf("md5hash")&&subsrc[sub_sel-1][2]!=null&&subsrc[sub_sel-1][2]!=""){			
			var xhr2 = new XMLHttpRequest();
			xhr2.onreadystatechange = function (){
				if (xhr2.readyState == 4) {
					if(xhr2.status==200){
						subsrc[sub_sel-1][2]=null;
						subsrc[sub_sel-1][1]=subsrc[sub_sel-1][1].replace("md5hash",xhr2.responseText);
						console.log(subsrc);
						showSubtitles();
					}
					else{
						
						sub_sel=0;
						$_("subtitle").style.display="none";
						Playerinf("");
						Main.popUp("Error download/parse subtitles<br>"+xhr2.status,2000);
					}
					
				}
				
			};		
			xhr2.open('GET', subsrc[sub_sel-1][2], true);
			xhr2.send();
			return;
		}
		if(subtitlesrc.indexOf("LOCAL_IP")>0) subtitlesrc=subtitlesrc.replace("LOCAL_IP",Main.GL["remoteip"].split(":")[0]);
		timerSub=setInterval("subupd();",320);							// we hav
	
			try{	
			var xhr = new XMLHttpRequest();
			xhr.onreadystatechange = function (){
				if (xhr.readyState == 4) {
					if(xhr.status==200){
						xmlDoc=xhr.responseText;
						if(xmlDoc.indexOf("#EXTM3U")>=0){
							return splitHls(xmlDoc);
						}
						parseVtt(xmlDoc);
					}
					else{
						if(subtitlesrc.indexOf("/xhr.php")==-1){
							subsrc[sub_sel-1][1]="http://195.88.208.101/xhr.php?u="+encodeURIComponent(subsrc[sub_sel-1][1]);
							showSubtitles();
							return;
						}
						sub_sel=0;
						$_("subtitle").style.display="none";
						Playerinf("");
						Main.popUp("Error download subtitles<br>"+xhr.status,2000);
					}
					
				}
				
			};
		
			xhr.open('GET', subtitlesrc, true);
			xhr.send();
			}
			catch(e){
				sub_sel=0;
				$_("subtitle").style.display="none";
				Playerinf("");
				Main.popUp("Error download subtitles<br>"+e.message,2000);
			}
			el.subcount = 0;

			// add event handler to be called when play button is pressed
			if(pmode=="html5"||pmode=="ifrhtml5"){
				video.addEventListener('seek', subRecount);			
			}

}
function subRecount(){
	if($_("subtitle").style.display=="none") return;
	console.log(el);
	el.subcount = 0;
	curTime=getCur()*moveSub;
	while (videosub_timecode_max(el.subtitles[el.subcount][1]) < curTime.toFixed(1)) {
		el.subcount++;
		if (el.subcount > el.subtitles.length-1) {
			el.subcount = el.subtitles.length-1;
			break;
		}
	}
	console.log("subRecount"+el.subcount);
}
function subupd(){
	try{
	if($_("subtitle").style.display=="none") {
		clearInterval(timerSub);
		return;
	}
	curTime=getCur()*moveSub;
	var subtitle = '';
	// check if the next subtitle is in the current time range
	if (curTime.toFixed(1) >= videosub_timecode_min(el.subtitles[el.subcount][1])  &&  curTime.toFixed(1) <= videosub_timecode_max(el.subtitles[el.subcount][1])) {
		subtitle = el.subtitles[el.subcount][2];
		if(typeof el.subtitles[el.subcount][3]!="undefined") subtitle += "<br>"+el.subtitles[el.subcount][3];
		console.log(el.subtitles[el.subcount]);
	}
	// is there a next timecode?
	if (curTime.toFixed(1) > videosub_timecode_max(el.subtitles[el.subcount][1])  && el.subcount < (el.subtitles.length-1)) {
		el.subcount++;
	}
	$_inner("subtitle",subtitle);
	}
	catch(e){
		$_inner("subtitle","");
	}

}